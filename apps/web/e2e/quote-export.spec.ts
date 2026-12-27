import { test, expect } from '@playwright/test';

test('PNG сохраняет разные фото через прокси и после предыдущего экспорта', async ({ page }) => {
  // Изолированная страница: проверяем настоящий экспорт без API и базы данных.
  await page.route('**/__quote-export-test', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<html><body style="margin:0"></body></html>' }),
  );
  await page.goto('/__quote-export-test');

  const images = await page.evaluate(() => {
    return ['#ff0000', '#0000ff'].map((color) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 20;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 20, 20);
      return canvas.toDataURL('image/png').split(',')[1];
    });
  });
  await page.route('**/api/images/proxy?*', (route) => {
    const source = new URL(route.request().url()).searchParams.get('url');
    return route.fulfill({
      contentType: 'image/png',
      body: Buffer.from(images[source?.includes('mdv') ? 0 : 1], 'base64'),
    });
  });

  const pixels = await page.evaluate(async () => {
    const modulePath = '/src/lib/quoteExport.tsx';
    const { buildQuotePngBlob } = await import(/* @vite-ignore */ modulePath);
    const node = document.createElement('div');
    node.style.cssText = 'display:flex;width:40px;height:20px;background:white';
    document.body.append(node);

    async function exportPhotos(products: string[]) {
      const photos = products.map((product) => {
        const img = document.createElement('img');
        img.width = img.height = 20;
        img.src = `/api/images/proxy?url=${encodeURIComponent(`https://zenair.by/${product}.png`)}`;
        return img;
      });
      node.replaceChildren(...photos);
      await Promise.all(photos.map((img) => img.decode()));
      const blob = await buildQuotePngBlob(node);
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      // pixelRatio=2: центры фотографий находятся на x=20 и x=60.
      return photos.map((_, index) => Array.from(ctx.getImageData(20 + index * 40, 20, 1, 1).data));
    }

    const previous = await exportPhotos(['cassette']);
    const current = await exportPhotos(['mdv', 'cassette']);
    return { previous, current };
  });

  expect(pixels.previous).toEqual([[0, 0, 255, 255]]);
  expect(pixels.current).toEqual([[255, 0, 0, 255], [0, 0, 255, 255]]);
});
