import { Document, Page, View, Text, Image, StyleSheet, Font } from '@react-pdf/renderer';
import robotoRegular from '@fontsource/roboto/files/roboto-cyrillic-400-normal.woff';
import robotoBold from '@fontsource/roboto/files/roboto-cyrillic-700-normal.woff';
import type { PromoDocumentData } from '../lib/promoDocumentData';
import { proxiedImageUrl } from '../lib/imageProxy';
import { getColorTheme } from '../lib/promoTemplates';
import { pickPromoStats } from '../lib/promoStats';

// Тот же приём, что и QuoteDocumentPdf — встроенные шрифты @react-pdf/renderer
// не содержат кириллицы, регистрируем свой Roboto из бандла.
Font.register({
  family: 'Roboto',
  fonts: [
    { src: robotoRegular, fontWeight: 400 },
    { src: robotoBold, fontWeight: 700 },
  ],
});

const styles = StyleSheet.create({
  page: { fontFamily: 'Roboto', fontSize: 10, color: '#111827' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 24,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center' },
  logo: { width: 30, height: 30, marginRight: 8 },
  brand: { fontSize: 16, fontWeight: 700, color: '#111827' },
  headerDate: { fontSize: 8, color: '#6b7280' },
  band: { alignItems: 'center', paddingVertical: 32, paddingHorizontal: 24, position: 'relative' },
  bandWithHero: { minHeight: 340 },
  heroImage: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%', objectFit: 'cover' },
  heroOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  bandContent: { alignItems: 'center', width: '100%' },
  description: { fontSize: 10, color: 'rgba(255,255,255,0.85)', textAlign: 'center', marginTop: 4 },
  statsRow: { flexDirection: 'row', justifyContent: 'center', marginTop: 18 },
  stat: { alignItems: 'center', marginHorizontal: 16 },
  statValue: { fontSize: 14, fontWeight: 700, color: '#ffffff' },
  statLabel: { fontSize: 7, color: 'rgba(255,255,255,0.75)', marginTop: 2, textTransform: 'uppercase' },
  promoCode: {
    marginTop: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.8)',
    borderRadius: 20,
    paddingVertical: 6,
    paddingHorizontal: 16,
  },
  promoCodeText: { fontSize: 10, fontWeight: 700, color: '#ffffff' },
  badge: {
    position: 'absolute',
    top: 16,
    right: 24,
    backgroundColor: '#ffffff',
    borderRadius: 12,
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  badgeText: { fontSize: 10, fontWeight: 700 },
  headline: { fontSize: 44, fontWeight: 700, color: '#ffffff', textAlign: 'center' },
  title: { fontSize: 14, fontWeight: 700, color: '#ffffff', textAlign: 'center', marginTop: 8 },
  imagesRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 24 },
  plus: { fontSize: 28, fontWeight: 700, color: '#ffffff', marginHorizontal: 12 },
  productImage: { width: 120, height: 120, borderRadius: 12, backgroundColor: '#ffffff', objectFit: 'contain' },
  productImagePlaceholder: {
    width: 120,
    height: 120,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  productImagePlaceholderText: { fontSize: 8, color: '#ffffff' },
  productName: { fontSize: 12, fontWeight: 700, color: '#ffffff', textAlign: 'center', marginTop: 16 },
  priceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  priceOriginal: { fontSize: 10, color: 'rgba(255,255,255,0.75)', textDecoration: 'line-through', marginRight: 10 },
  priceDiscounted: { fontSize: 16, fontWeight: 700, color: '#ffffff' },
  clientSection: { flexDirection: 'row', flexWrap: 'wrap', padding: 24 },
  clientLine: { marginRight: 24 },
  label: { fontWeight: 700 },
  footer: { borderTopWidth: 1, borderTopColor: '#e5e7eb', paddingTop: 12, paddingHorizontal: 24, paddingBottom: 24, fontSize: 8, color: '#6b7280' },
});

function formatDate(date: Date): string {
  return date.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

interface PromoDocumentPdfProps {
  data: PromoDocumentData;
  logoDataUrl?: string;
}

// Тот же принцип, что PromoDocument.tsx (PNG) — один компонент, раскладка
// ветвится по data.discountType, а не три отдельных файла. PDF —
// вспомогательный «документ»-вариант, визуально проще PNG (см. PROGRESS.md).
export function PromoDocumentPdf({ data, logoDataUrl }: PromoDocumentPdfProps) {
  const theme = getColorTheme(data.colorTheme);
  const proxiedUrl = proxiedImageUrl(data.product.imageUrl);
  // heroImageUrl — свой файл с /api/images/upload (тот же домен), прокси не
  // нужен (см. тот же комментарий в PromoDocument.tsx).
  const heroUrl = data.heroImageUrl ?? null;
  const stats = pickPromoStats(data.product.attributes);

  const headline =
    data.discountType === 'PERCENT'
      ? `-${data.discountPercent}%`
      : data.discountType === 'BUNDLE'
        ? `${data.bundlePayCount}+${data.bundleFreeCount}`
        : `${data.priceDiscounted} BYN`;

  const productImage = proxiedUrl ? (
    <Image src={proxiedUrl} style={styles.productImage} />
  ) : (
    <View style={styles.productImagePlaceholder}>
      <Text style={styles.productImagePlaceholderText}>нет фото</Text>
    </View>
  );

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            {logoDataUrl && <Image src={logoDataUrl} style={styles.logo} />}
            <Text style={styles.brand}>{data.company.name}</Text>
          </View>
          <Text style={styles.headerDate}>{formatDate(data.date)}</Text>
        </View>

        <View style={[styles.band, heroUrl ? styles.bandWithHero : { backgroundColor: theme.accentHex }]}>
          {heroUrl && (
            <>
              <Image src={heroUrl} style={styles.heroImage} />
              <View style={styles.heroOverlay} />
            </>
          )}

          <View style={styles.bandContent}>
            <View style={styles.badge}>
              <Text style={[styles.badgeText, { color: theme.accentHex }]}>{data.badgeText}</Text>
            </View>

            <Text style={styles.headline}>{headline}</Text>
            <Text style={styles.title}>{data.title}</Text>
            {data.description && <Text style={styles.description}>{data.description}</Text>}

            <View style={styles.imagesRow}>
              {data.discountType === 'BUNDLE' ? (
                <>
                  {productImage}
                  <Text style={styles.plus}>+</Text>
                  {productImage}
                </>
              ) : (
                productImage
              )}
            </View>

            <Text style={styles.productName}>{data.product.name}</Text>
            <View style={styles.priceRow}>
              <Text style={styles.priceOriginal}>{data.priceOriginal} BYN</Text>
              <Text style={styles.priceDiscounted}>{data.priceDiscounted} BYN</Text>
            </View>

            {stats.length > 0 && (
              <View style={styles.statsRow}>
                {stats.map((stat) => (
                  <View key={stat.label} style={styles.stat}>
                    <Text style={styles.statValue}>{stat.value}</Text>
                    <Text style={styles.statLabel}>{stat.label}</Text>
                  </View>
                ))}
              </View>
            )}

            {data.promoCode && (
              <View style={styles.promoCode}>
                <Text style={styles.promoCodeText}>Промокод: {data.promoCode}</Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.clientSection}>
          <Text style={styles.clientLine}>
            <Text style={styles.label}>Заказчик: </Text>
            {data.client.name}
          </Text>
          <Text style={styles.clientLine}>
            <Text style={styles.label}>Телефон: </Text>
            {data.client.phone}
          </Text>
          {data.client.address && (
            <Text style={styles.clientLine}>
              <Text style={styles.label}>Адрес: </Text>
              {data.client.address}
            </Text>
          )}
        </View>

        <View style={styles.footer}>
          <Text>
            {data.company.site} · {data.company.phone} · {data.company.hours}
          </Text>
        </View>
      </Page>
    </Document>
  );
}
