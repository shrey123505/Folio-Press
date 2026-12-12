import { useEffect, useRef, useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';
import { Eraser, PenTool, Trash2, Upload } from 'lucide-react';
import { formatIsoToday } from '../../utils/smartVariables';
import { insertBlockAtTopLevel } from '../blockInsert';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    signatureBlock: {
      insertSignatureBlock: () => ReturnType;
    };
  }
}

function SignatureBlockView({ node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const { signatureDataUrl, signerName, signerRole, signedDate } = node.attrs as {
    signatureDataUrl: string;
    signerName: string;
    signerRole: string;
    signedDate: string;
  };

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const drawingRef = useRef(false);
  const [drawingMode, setDrawingMode] = useState(!signatureDataUrl);

  useEffect(() => {
    if (!drawingMode || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (signatureDataUrl) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      img.src = signatureDataUrl;
    }
  }, [drawingMode]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0F172A';
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!drawingRef.current || !canvasRef.current) return;
    drawingRef.current = false;
    const dataUrl = canvasRef.current.toDataURL('image/png');
    updateAttributes({ signatureDataUrl: dataUrl });
  };

  const handleClear = () => {
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
    updateAttributes({ signatureDataUrl: '' });
    setDrawingMode(true);
  };

  const handleUploadPng = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateAttributes({ signatureDataUrl: reader.result });
        setDrawingMode(false);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <NodeViewWrapper
      data-type="signature-block"
      className={`group relative my-5 max-w-md rounded-lg border border-[#E2E6EC] bg-white p-4 text-[#111827] dark:border-[#2A303C] dark:bg-[#1E222B] dark:text-[#F1F5F9] ${
        selected ? 'ring-2 ring-[#2563EB]' : ''
      }`}
    >
      <div
        contentEditable={false}
        className="no-print mb-2 flex items-center justify-between text-[11px]"
      >
        <span className="inline-flex items-center gap-1 font-semibold text-[#64748B] dark:text-[#94A3B8]">
          <PenTool className="h-3 w-3 text-[#2563EB]" />
          <span>Authorized Signature</span>
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setDrawingMode((v) => !v)}
            className="rounded px-1.5 py-0.5 font-medium text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]"
          >
            {drawingMode ? 'Lock' : 'Draw'}
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#2A303C]"
          >
            <Upload className="h-3 w-3" />
            <span>PNG</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/webp,image/jpeg"
            onChange={handleUploadPng}
            className="hidden"
            aria-label="Upload signature image"
          />
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear signature"
            title="Clear signature"
            className="inline-flex h-5.5 w-5.5 items-center justify-center rounded text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#111827] dark:hover:bg-[#2A303C]"
          >
            <Eraser className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => deleteNode()}
            aria-label="Delete signature block"
            className="inline-flex h-5.5 w-5.5 items-center justify-center rounded text-[#64748B] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Signature Pad or Rendered Image */}
      <div
        contentEditable={false}
        className="relative mb-3 overflow-hidden rounded border border-dashed border-[#CBD5E1] bg-white dark:border-[#3B4454]"
      >
        {drawingMode ? (
          <canvas
            ref={canvasRef}
            width={420}
            height={110}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            aria-label="Signature drawing pad"
            className="block h-[96px] w-full cursor-crosshair touch-none bg-white"
          />
        ) : signatureDataUrl ? (
          <img
            src={signatureDataUrl}
            alt={`Signature of ${signerName || 'Signer'}`}
            className="mx-auto block h-[96px] max-w-full object-contain py-1"
          />
        ) : (
          <button
            type="button"
            onClick={() => setDrawingMode(true)}
            className="flex h-[96px] w-full items-center justify-center text-xs text-[#64748B]"
          >
            Click to draw signature or upload PNG
          </button>
        )}
      </div>

      {/* Signer Metadata Line */}
      <div
        contentEditable={false}
        className="grid grid-cols-1 gap-1.5 border-t border-[#CBD5E1] pt-2.5 sm:grid-cols-2 dark:border-[#3B4454]"
      >
        <div>
          <input
            type="text"
            value={signerName || ''}
            onChange={(e) => updateAttributes({ signerName: e.target.value })}
            placeholder="Signer Full Name"
            aria-label="Signer name"
            className="w-full bg-transparent text-xs font-semibold text-[#111827] placeholder:text-[#94A3B8] focus:outline-none dark:text-[#F1F5F9]"
          />
          <input
            type="text"
            value={signerRole || ''}
            onChange={(e) => updateAttributes({ signerRole: e.target.value })}
            placeholder="Title / Role"
            aria-label="Signer role or title"
            className="mt-0.5 w-full bg-transparent text-[11px] text-[#64748B] placeholder:text-[#94A3B8] focus:outline-none dark:text-[#94A3B8]"
          />
        </div>
        <div className="sm:text-right">
          <div className="text-[10px] font-medium uppercase tracking-wider text-[#94A3B8]">
            Date Signed
          </div>
          <input
            type="text"
            value={signedDate || ''}
            onChange={(e) => updateAttributes({ signedDate: e.target.value })}
            placeholder="Date"
            aria-label="Date signed"
            className="mt-0.5 w-full bg-transparent text-xs tabular-nums text-[#111827] focus:outline-none sm:text-right dark:text-[#F1F5F9]"
          />
        </div>
      </div>
    </NodeViewWrapper>
  );
}

export const SignatureBlockNode = Node.create({
  name: 'signatureBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      signatureDataUrl: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-sig') || el.querySelector('img')?.getAttribute('src') || '',
        renderHTML: (attrs) => ({ 'data-sig': attrs.signatureDataUrl || '' }),
      },
      signerName: {
        default: 'Alex Morgan',
        parseHTML: (el) => el.getAttribute('data-signer') || 'Alex Morgan',
        renderHTML: (attrs) => ({ 'data-signer': attrs.signerName || '' }),
      },
      signerRole: {
        default: 'Managing Director',
        parseHTML: (el) => el.getAttribute('data-role') || 'Managing Director',
        renderHTML: (attrs) => ({ 'data-role': attrs.signerRole || '' }),
      },
      signedDate: {
        default: formatIsoToday(),
        parseHTML: (el) => el.getAttribute('data-date') || formatIsoToday(),
        renderHTML: (attrs) => ({ 'data-date': attrs.signedDate || '' }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="signature-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    const sig = (HTMLAttributes['data-sig'] as string) || '';
    const name = (HTMLAttributes['data-signer'] as string) || 'Authorized Signer';
    const role = (HTMLAttributes['data-role'] as string) || '';
    const date = (HTMLAttributes['data-date'] as string) || '';
    const children: unknown[] = [];
    if (sig) {
      children.push(['img', { src: sig, alt: `Signature of ${name}`, style: 'max-height:76px;display:block;margin-bottom:8px;' }]);
    }
    children.push([
      'div',
      { style: 'border-top:1px solid #cbd5e1;padding-top:6px;display:flex;justify-content:space-between;font-size:12px;' },
      ['span', {}, `${name}${role ? ` — ${role}` : ''}`],
      ['span', {}, date],
    ]);

    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'signature-block',
        class: 'folio-signature-block',
        style: 'max-width:360px;margin:20px 0;padding:12px;border:1px solid #e2e6ec;border-radius:8px;',
      }),
      ...children,
    ] as never;
  },

  addNodeView() {
    return ReactNodeViewRenderer(SignatureBlockView);
  },

  addCommands() {
    return {
      insertSignatureBlock:
        () =>
        (props) => {
          return insertBlockAtTopLevel(props, {
            type: this.name,
            attrs: {
              signatureDataUrl: '',
              signerName: 'Alex Morgan',
              signerRole: 'Managing Director',
              signedDate: formatIsoToday(),
            },
          });
        },
    };
  },
});
