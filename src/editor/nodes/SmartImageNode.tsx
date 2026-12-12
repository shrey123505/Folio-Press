import { useEffect, useRef, useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type Editor,
  type NodeViewProps,
} from '@tiptap/react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Image as ImageIcon,
  Layers,
  PanelLeft,
  PanelRight,
  Square,
  Trash2,
} from 'lucide-react';
import { resolveMediaObjectUrl, saveImageBlob } from '../../utils/mediaStore';

export type SmartImageAlign = 'left' | 'center' | 'right' | 'float-left' | 'float-right';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    smartImage: {
      insertSmartImage: (attrs: {
        mediaId?: string;
        src: string;
        alt?: string;
        caption?: string;
        widthPct?: number;
        align?: SmartImageAlign;
        radius?: number;
        shadow?: boolean;
      }) => ReturnType;
    };
  }
}

export async function insertImageFileIntoEditor(editor: Editor, file: File | Blob): Promise<void> {
  const name = file instanceof File ? file.name : 'pasted-image.png';
  const { mediaId, objectUrl } = await saveImageBlob(file, name);
  editor
    .chain()
    .focus()
    .insertSmartImage({
      mediaId,
      src: objectUrl,
      alt: name.replace(/\.[^.]+$/, ''),
      caption: '',
      widthPct: 75,
      align: 'center',
      radius: 8,
      shadow: true,
    })
    .run();
}

function SmartImageView({ node, updateAttributes, selected, deleteNode }: NodeViewProps) {
  const { mediaId, src, alt, caption, widthPct, align, radius, shadow } = node.attrs as {
    mediaId: string;
    src: string;
    alt: string;
    caption: string;
    widthPct: number;
    align: SmartImageAlign;
    radius: number;
    shadow: boolean;
  };

  const [resolvedUrl, setResolvedUrl] = useState<string>(src || '');
  const [resizing, setResizing] = useState(false);
  const [captionFocused, setCaptionFocused] = useState(false);
  const figureRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    if (mediaId) {
      resolveMediaObjectUrl(mediaId).then((url) => {
        if (active && url) setResolvedUrl(url);
      });
    } else if (src) {
      setResolvedUrl(src);
    }
    return () => {
      active = false;
    };
  }, [mediaId, src]);

  const startResize = (event: React.MouseEvent, direction: 'left' | 'right') => {
    event.preventDefault();
    event.stopPropagation();
    const fig = figureRef.current;
    const proseRoot = fig?.closest('.ProseMirror') as HTMLElement | null;
    const container = proseRoot ?? fig?.parentElement?.parentElement;
    if (!fig || !container) return;

    const startX = event.clientX;
    const startPct = widthPct || 75;
    const containerWidth = Math.max(240, container.getBoundingClientRect().width);
    setResizing(true);

    const onMove = (moveEvent: MouseEvent) => {
      const deltaPx = moveEvent.clientX - startX;
      const signed = direction === 'right' ? deltaPx : -deltaPx;
      const deltaPct = (signed / containerWidth) * 100;
      const nextPct = Math.round(Math.max(8, Math.min(100, startPct + deltaPct)));
      updateAttributes({ widthPct: nextPct });
    };

    const onUp = () => {
      setResizing(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const isFloated = align === 'float-left' || align === 'float-right';
  const clampedWidthPct = Math.max(8, Math.min(100, Number(widthPct) || 75));

  const wrapperClass =
    align === 'float-left'
      ? 'float-left mr-4 mb-2 mt-1 clear-none'
      : align === 'float-right'
      ? 'float-right ml-4 mb-2 mt-1 clear-none'
      : 'my-3 clear-both';

  const figureAlignClass = isFloated
    ? 'w-full'
    : align === 'left'
    ? 'mr-auto'
    : align === 'right'
    ? 'ml-auto'
    : 'mx-auto';

  const cycleRadius = () => {
    const steps = [0, 8, 16, 24];
    const next = steps[(steps.indexOf(radius) + 1) % steps.length] ?? 8;
    updateAttributes({ radius: next });
  };

  const showCaptionInput = Boolean(caption) || selected || captionFocused;

  return (
    <NodeViewWrapper
      as="div"
      data-smart-image-wrapper="true"
      data-align={align}
      style={isFloated ? { width: `${clampedWidthPct}%`, maxWidth: '100%' } : undefined}
      className={wrapperClass}
    >
      <figure
        ref={figureRef}
        data-type="smart-image"
        data-align={align}
        style={isFloated ? { width: '100%' } : { width: `${clampedWidthPct}%` }}
        className={`group relative max-w-full ${figureAlignClass}`}
      >
        {/* Hover / Selected Floating Controls */}
        <div
          contentEditable={false}
          className={`no-print absolute -top-9 left-1/2 z-30 flex -translate-x-1/2 items-center gap-0.5 whitespace-nowrap rounded-lg border border-[#E2E6EC] bg-[#111827] px-1.5 py-1 text-white shadow-lg transition-opacity dark:border-[#3B4454] ${
            selected || resizing ? 'opacity-100' : 'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100'
          }`}
        >
          {(
            [
              { id: 'left', icon: AlignLeft, label: 'Align image left' },
              { id: 'center', icon: AlignCenter, label: 'Align image center' },
              { id: 'right', icon: AlignRight, label: 'Align image right' },
              { id: 'float-left', icon: PanelLeft, label: 'Float left (text wraps right / center)' },
              { id: 'float-right', icon: PanelRight, label: 'Float right (text wraps left / center)' },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => updateAttributes({ align: item.id })}
                aria-label={item.label}
                title={item.label}
                className={`inline-flex h-6 w-6 items-center justify-center rounded ${
                  align === item.id ? 'bg-[#2563EB] text-white' : 'text-neutral-300 hover:bg-white/15'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            );
          })}
          <span className="mx-0.5 h-3.5 w-px bg-white/20" />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={cycleRadius}
            aria-label="Cycle corner radius"
            title={`Border radius: ${radius}px`}
            className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[10.5px] font-medium text-neutral-200 hover:bg-white/15"
          >
            <Square className="h-3 w-3" />
            <span>{radius}px</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => updateAttributes({ shadow: !shadow })}
            aria-label="Toggle subtle shadow"
            title="Toggle subtle shadow"
            className={`inline-flex h-6 items-center gap-1 rounded px-1.5 text-[10.5px] font-medium ${
              shadow ? 'bg-white/20 text-white' : 'text-neutral-300 hover:bg-white/15'
            }`}
          >
            <Layers className="h-3 w-3" />
            <span>Shadow</span>
          </button>
          <span className="mx-0.5 h-3.5 w-px bg-white/20" />
          <span className="px-1 font-mono text-[10px] text-neutral-300 tabular-nums">{clampedWidthPct}%</span>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => deleteNode()}
            aria-label="Delete image"
            title="Delete image"
            className="inline-flex h-6 w-6 items-center justify-center rounded text-red-300 hover:bg-red-500/20"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Tight Image Surface + Corner Resize Handles (selection ring hugs the image itself) */}
        <div
          className={`relative leading-none transition-shadow ${
            selected || resizing ? 'ring-2 ring-[#2563EB] ring-offset-1' : ''
          }`}
          style={{ borderRadius: `${radius}px` }}
        >
          {resolvedUrl ? (
            <img
              src={resolvedUrl}
              alt={alt || caption || 'Inserted image'}
              draggable={false}
              style={{
                borderRadius: `${radius}px`,
                boxShadow: shadow ? '0 10px 26px -10px rgba(15, 23, 42, 0.28)' : 'none',
              }}
              className="block h-auto w-full select-none object-contain"
            />
          ) : (
            <div className="flex h-36 w-full items-center justify-center rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8F9FB] text-xs text-[#64748B] dark:border-[#3B4454] dark:bg-[#161920]">
              <ImageIcon className="mr-2 h-4 w-4" />
              <span>Loading media…</span>
            </div>
          )}

          {/* Left & Right Corner Resize Handles */}
          <div
            contentEditable={false}
            role="separator"
            aria-label="Resize image from bottom right"
            onMouseDown={(e) => startResize(e, 'right')}
            className="no-print absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-full border-2 border-white bg-[#2563EB] opacity-0 shadow transition-opacity group-hover:opacity-100"
            style={{ opacity: selected || resizing ? 1 : undefined }}
          />
          <div
            contentEditable={false}
            role="separator"
            aria-label="Resize image from bottom left"
            onMouseDown={(e) => startResize(e, 'left')}
            className="no-print absolute -bottom-1.5 -left-1.5 h-3.5 w-3.5 cursor-nesw-resize rounded-full border-2 border-white bg-[#2563EB] opacity-0 shadow transition-opacity group-hover:opacity-100"
            style={{ opacity: selected || resizing ? 1 : undefined }}
          />
        </div>

        {/* Editable Caption — zero height when empty and unselected so image box stays tight */}
        {showCaptionInput && (
          <figcaption contentEditable={false} className="mt-1">
            <input
              type="text"
              value={caption || ''}
              onFocus={() => setCaptionFocused(true)}
              onBlur={() => setCaptionFocused(false)}
              onChange={(e) => updateAttributes({ caption: e.target.value })}
              placeholder="Add caption…"
              aria-label="Image caption"
              className="w-full bg-transparent text-center text-xs text-[#64748B] placeholder:text-[#94A3B8]/70 focus:outline-none dark:text-[#94A3B8]"
            />
          </figcaption>
        )}
      </figure>
    </NodeViewWrapper>
  );
}

export const SmartImageNode = Node.create({
  name: 'smartImage',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      mediaId: { default: '' },
      src: { default: '' },
      alt: { default: '' },
      caption: { default: '' },
      widthPct: { default: 75 },
      align: { default: 'center' },
      radius: { default: 8 },
      shadow: { default: true },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'figure[data-type="smart-image"]',
        getAttrs: (el) => {
          const fig = el as HTMLElement;
          const img = fig.querySelector('img');
          const cap = fig.querySelector('figcaption');
          return {
            mediaId: img?.getAttribute('data-media-id') || fig.getAttribute('data-media-id') || '',
            src: img?.getAttribute('src') || '',
            alt: img?.getAttribute('alt') || '',
            caption: cap?.textContent || fig.getAttribute('data-caption') || '',
            widthPct: Number(fig.getAttribute('data-width')) || 75,
            align: (fig.getAttribute('data-align') as SmartImageAlign) || 'center',
            radius: Number(fig.getAttribute('data-radius') ?? 8),
            shadow: fig.getAttribute('data-shadow') !== 'false',
          };
        },
      },
      {
        tag: 'img[src]',
        getAttrs: (el) => {
          const img = el as HTMLElement;
          return {
            mediaId: img.getAttribute('data-media-id') || '',
            src: img.getAttribute('src') || '',
            alt: img.getAttribute('alt') || '',
            caption: '',
            widthPct: 75,
            align: 'center',
            radius: 8,
            shadow: true,
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const { mediaId, src, alt, caption, widthPct, align, radius, shadow } = HTMLAttributes as {
      mediaId: string;
      src: string;
      alt: string;
      caption: string;
      widthPct: number;
      align: SmartImageAlign;
      radius: number;
      shadow: boolean;
    };

    const alignStyle =
      align === 'float-left'
        ? 'float:left;margin:0 18px 12px 0;'
        : align === 'float-right'
        ? 'float:right;margin:0 0 12px 18px;'
        : align === 'left'
        ? 'margin-right:auto;'
        : align === 'right'
        ? 'margin-left:auto;'
        : 'margin-left:auto;margin-right:auto;';

    const children: unknown[] = [
      [
        'img',
        {
          src: src || '',
          alt: alt || caption || '',
          'data-media-id': mediaId || '',
          style: `width:100%;height:auto;border-radius:${radius ?? 8}px;${
            shadow ? 'box-shadow:0 10px 26px -10px rgba(15,23,42,0.28);' : ''
          }`,
        },
      ],
    ];
    if (caption) {
      children.push(['figcaption', {}, caption]);
    }

    return [
      'figure',
      mergeAttributes({
        'data-type': 'smart-image',
        'data-media-id': mediaId || '',
        'data-width': String(widthPct || 75),
        'data-align': align || 'center',
        'data-radius': String(radius ?? 8),
        'data-shadow': shadow ? 'true' : 'false',
        'data-caption': caption || '',
        style: `width:${widthPct || 75}%;max-width:100%;${alignStyle}`,
      }),
      ...children,
    ] as never;
  },

  addNodeView() {
    return ReactNodeViewRenderer(SmartImageView);
  },

  addCommands() {
    return {
      insertSmartImage:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent([
            { type: this.name, attrs },
            { type: 'paragraph' },
          ]);
        },
    };
  },
});
