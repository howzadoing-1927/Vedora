type DiagramSvgProps = {
  svg: string;
  className?: string;
  title?: string;
};

/** SVGs derived from OCR/model output remain untrusted; image rendering disables scripts. */
export default function DiagramSvg({ svg, className, title }: DiagramSvgProps) {
  if (!svg.trim()) return null;
  // Inline legacy SVGs could omit xmlns; standalone SVG images require it.
  const imageSvg = svg.replace(/<svg\b([^>]*)>/i, (tag, attributes: string) =>
    /\sxmlns\s*=/.test(attributes)
      ? tag
      : tag.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"'),
  );
  return (
    <figure className={className ?? 'ws-diagram'} title={title}>
      <div className="ws-diagram__svg">
        <img
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(imageSvg)}`}
          alt={title ?? 'Worksheet diagram'}
        />
      </div>
    </figure>
  );
}
