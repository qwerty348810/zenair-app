import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

// Ширина печатного документа (QuoteDocument/PromoDocument — оба 794px, А4 при
// 96 dpi). Масштаб по умолчанию — на случай, когда ширину контейнера измерить
// не удалось (jsdom в тестах, отсутствие ResizeObserver): 794 × 0.45 ≈ 357px,
// влезает даже в узкий телефон.
const DOC_WIDTH = 794;
const FALLBACK_SCALE = 0.45;

/**
 * Показывает печатный документ уменьшенной копией, подогнанной по ширине
 * контейнера. Масштабирует `transform: scale` на обёртке — сам узел остаётся
 * полноразмерным, поэтому html-to-image снимает его в исходном размере (см.
 * buildQuotePngBlob, где width/height берутся из offsetWidth/offsetHeight:
 * transform на них не влияет).
 */
export function DocumentPreview({
  children,
  maxHeightClass = 'max-h-[45vh]',
}: {
  children: ReactNode;
  maxHeightClass?: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(FALLBACK_SCALE);
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || typeof ResizeObserver === 'undefined') return;

    const update = () => {
      const width = box.clientWidth;
      // Документ не растягиваем сверх натуральной величины — на широком
      // десктопе он должен остаться A4, а не разъехаться.
      if (width > 0) setScale(Math.min(1, width / DOC_WIDTH));
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  // transform не участвует в потоке, поэтому высоту масштабированной копии
  // приходится задавать руками — иначе контейнер схлопнется в ноль. Без
  // списка зависимостей: высота зависит от содержимого документа.
  useLayoutEffect(() => {
    if (innerRef.current) setHeight(innerRef.current.offsetHeight);
  });

  return (
    <div ref={boxRef} className={`${maxHeightClass} overflow-y-auto rounded border border-gray-200 bg-white`}>
      <div style={{ width: DOC_WIDTH * scale, height: height * scale }}>
        <div
          ref={innerRef}
          style={{ width: DOC_WIDTH, transform: `scale(${scale})`, transformOrigin: 'top left' }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
