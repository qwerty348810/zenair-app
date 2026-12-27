import { Document, Page, View, Text, Image, StyleSheet, Font } from '@react-pdf/renderer';
import robotoRegular from '@fontsource/roboto/files/roboto-cyrillic-400-normal.woff';
import robotoBold from '@fontsource/roboto/files/roboto-cyrillic-700-normal.woff';
import type { QuoteDocumentData } from '../lib/quoteDocumentData';
import { getItemAttributeRows } from '../lib/quoteDocumentData';
import { proxiedImageUrl } from '../lib/imageProxy';

// Встроенные шрифты @react-pdf/renderer (Helvetica и т.п.) не содержат
// кириллических глифов — без своего шрифта весь русский текст в PDF выйдет
// пустыми прямоугольниками. Roboto-cyrillic из @fontsource — самодостаточный
// файл в бандле (не внешний CDN), не зависит от сети на клиенте.
Font.register({
  family: 'Roboto',
  fonts: [
    { src: robotoRegular, fontWeight: 400 },
    { src: robotoBold, fontWeight: 700 },
  ],
});

const styles = StyleSheet.create({
  page: { fontFamily: 'Roboto', fontSize: 10, padding: 32, color: '#111827' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    borderBottomWidth: 2,
    borderBottomColor: '#3b82f6',
    paddingBottom: 12,
    marginBottom: 16,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center' },
  logo: { width: 34, height: 34, marginRight: 10 },
  brand: { fontSize: 20, fontWeight: 700, color: '#3b82f6' },
  brandSub: { fontSize: 8, color: '#6b7280', marginTop: 2 },
  headerRight: { textAlign: 'right', fontSize: 8, color: '#6b7280' },
  headerContact: { marginTop: 4, color: '#374151', fontWeight: 700 },
  section: { marginBottom: 12 },
  clientRow: { flexDirection: 'row', flexWrap: 'wrap' },
  clientLine: { marginBottom: 2, marginRight: 24 },
  label: { fontWeight: 700 },
  banner: {
    marginBottom: 12,
    height: 40,
    borderRadius: 6,
    backgroundColor: '#3b82f6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerText: { color: '#ffffff', fontSize: 12, fontWeight: 700 },
  // Без фиксированной height (в отличие от bannerImage выше) — иначе широкая,
  // но не экстремально широкая картинка (например 1200×300) обрезается сверху
  // и снизу под objectFit: 'cover' вместо того, чтобы просто показаться целиком
  // с высотой по её собственным пропорциям (см. PROGRESS.md).
  bannerImage: { width: '100%', marginBottom: 12, borderRadius: 6 },
  sectionTitle: { fontSize: 10, fontWeight: 700, marginBottom: 6, color: '#1f2937' },
  itemCard: {
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 4,
    padding: 8,
    marginBottom: 6,
  },
  itemName: { fontSize: 10, fontWeight: 700, marginBottom: 6, color: '#111827' },
  itemBody: { flexDirection: 'row' },
  itemImage: { width: 60, height: 60, marginRight: 10, objectFit: 'contain' },
  itemImagePlaceholder: {
    width: 60,
    height: 60,
    marginRight: 10,
    backgroundColor: '#e8e8e8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemImagePlaceholderText: { fontSize: 6, color: '#4b5563' },
  attrColumns: { flex: 1, flexDirection: 'row' },
  attrColumn: { flex: 1 },
  attrColumnRight: { flex: 1, marginLeft: 12 },
  attrRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 1 },
  attrLabel: { fontSize: 8, color: '#6b7280' },
  attrValue: { fontSize: 8, color: '#1f2937', fontWeight: 700 },
  itemPriceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#f3f4f6',
    marginTop: 6,
    paddingTop: 6,
  },
  itemPriceQty: { color: '#6b7280' },
  itemPriceSum: { fontWeight: 700 },
  row: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
    paddingVertical: 4,
  },
  cellName: { flex: 1 },
  cellQty: { width: 60, textAlign: 'right', color: '#6b7280' },
  cellPrice: { width: 70, textAlign: 'right', color: '#6b7280' },
  cellSum: { width: 80, textAlign: 'right', fontWeight: 700, paddingLeft: 8 },
  totals: { alignSelf: 'flex-end', width: 220, marginBottom: 12 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
  totalRowMuted: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2, color: '#6b7280' },
  totalFinal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
    marginTop: 4,
    paddingTop: 4,
    fontWeight: 700,
  },
  installTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
    marginTop: 4,
    paddingTop: 4,
    fontWeight: 700,
  },
  footer: { borderTopWidth: 1, borderTopColor: '#e5e7eb', paddingTop: 12, marginTop: 12, fontSize: 8, color: '#6b7280' },
  footerLine: { marginBottom: 2 },
  footerThanks: { marginTop: 4, fontWeight: 700, color: '#374151' },
});

function formatDate(date: Date): string {
  return date.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

interface QuoteDocumentPdfProps {
  data: QuoteDocumentData;
  logoDataUrl?: string;
  // Только для data.banner?.kind === 'image' — @react-pdf/renderer вставляет
  // только растровые картинки, конвертация в data URL (см. lib/svgToPng.ts)
  // происходит до рендера, тем же приёмом, что и logoDataUrl.
  bannerDataUrl?: string;
}

export function QuoteDocumentPdf({ data, logoDataUrl, bannerDataUrl }: QuoteDocumentPdfProps) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            {logoDataUrl && <Image src={logoDataUrl} style={styles.logo} />}
            <View>
              <Text style={styles.brand}>{data.company.name}</Text>
              <Text style={styles.brandSub}>{data.company.site}</Text>
            </View>
          </View>
          <View style={styles.headerRight}>
            <Text>Коммерческое предложение</Text>
            <Text>{formatDate(data.date)}</Text>
            <Text style={styles.headerContact}>{data.company.phone}</Text>
            <Text>{data.company.hours}</Text>
          </View>
        </View>

        {data.banner &&
          (data.banner.kind === 'image'
            ? bannerDataUrl && <Image src={bannerDataUrl} style={styles.bannerImage} />
            : (
                <View style={styles.banner}>
                  <Text style={styles.bannerText}>{data.banner.headline}</Text>
                </View>
              ))}

        <View style={[styles.section, styles.clientRow]}>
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

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Оборудование</Text>
          {data.items.map((item, i) => {
            const attrRows = getItemAttributeRows(item.attributes);
            const proxiedUrl = proxiedImageUrl(item.imageUrl);
            return (
              <View key={i} style={styles.itemCard}>
                <Text style={styles.itemName}>{item.name}</Text>
                <View style={styles.itemBody}>
                  {proxiedUrl ? (
                    <Image src={proxiedUrl} style={styles.itemImage} />
                  ) : (
                    <View style={styles.itemImagePlaceholder}>
                      <Text style={styles.itemImagePlaceholderText}>нет фото</Text>
                    </View>
                  )}
                  <View style={styles.attrColumns}>
                    <View style={styles.attrColumn}>
                      {attrRows.filter((_, idx) => idx % 2 === 0).map((row) => (
                        <View key={row.label} style={styles.attrRow}>
                          <Text style={styles.attrLabel}>{row.label}</Text>
                          <Text style={styles.attrValue}>{row.value}</Text>
                        </View>
                      ))}
                    </View>
                    <View style={styles.attrColumnRight}>
                      {attrRows.filter((_, idx) => idx % 2 === 1).map((row) => (
                        <View key={row.label} style={styles.attrRow}>
                          <Text style={styles.attrLabel}>{row.label}</Text>
                          <Text style={styles.attrValue}>{row.value}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                </View>
                <View style={styles.itemPriceRow}>
                  <Text style={styles.itemPriceQty}>
                    {item.qty} шт. × {item.price} BYN
                  </Text>
                  <Text style={styles.itemPriceSum}>{item.price * item.qty} BYN</Text>
                </View>
              </View>
            );
          })}
        </View>

        {data.works.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Монтаж</Text>
            {data.works.map((work) => (
              <View key={work.code} style={styles.row}>
                <Text style={styles.cellName}>{work.title}</Text>
                <Text style={styles.cellQty}>
                  {work.isBase ? `Монтаж за единицу x${work.qty}` : `${work.qty} шт.`}
                </Text>
                <Text style={styles.cellPrice}>{work.price} BYN</Text>
                <Text style={styles.cellSum}>{work.price * work.qty} BYN</Text>
              </View>
            ))}
            <View style={styles.installTotalRow}>
              <Text>Итого Монтаж</Text>
              <Text>{data.installationTotal} BYN</Text>
            </View>
          </View>
        )}

        <View style={styles.totals}>
          <View style={styles.totalRow}>
            <Text>Цена</Text>
            <Text>{data.equipmentSubtotal} BYN</Text>
          </View>
          {data.discountPercent > 0 && (
            <>
              <View style={styles.totalRowMuted}>
                <Text>Ваша скидка</Text>
                <Text>{data.discountPercent}%</Text>
              </View>
              <View style={styles.totalRow}>
                <Text>Цена со скидкой</Text>
                <Text>{data.discountedProducts} BYN</Text>
              </View>
            </>
          )}
          <View style={styles.totalRow}>
            <Text>Монтаж</Text>
            <Text>{data.installationTotal} BYN</Text>
          </View>
          <View style={styles.totalFinal}>
            <Text>Итого (Оборудование + Монтаж)</Text>
            <Text>{data.total} BYN</Text>
          </View>
          {data.prepaymentPercent > 0 && (
            <View style={styles.totalRow}>
              <Text>Предоплата</Text>
              <Text>{data.prepaymentPercent}%</Text>
            </View>
          )}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerLine}>
            Гарантия на оборудование {data.guaranteeEquipmentMonths} мес., на монтаж {data.guaranteeInstallationMonths} мес.
          </Text>
          <Text style={styles.footerLine}>
            Срок поставки — {data.deliveryDays} раб. дн., срок работ — {data.workDays} дн.
          </Text>
          <Text style={styles.footerLine}>Доставка бесплатно со склада.</Text>
          <Text style={styles.footerThanks}>
            Благодарим за сотрудничество! Больше предложений на сайте {data.company.site}
          </Text>
        </View>
      </Page>
    </Document>
  );
}
