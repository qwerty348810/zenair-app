import { COMPANY_INFO } from '../lib/companyInfo';
import { useVenue } from '../hooks/useVenue';

// Данные заведения текущего менеджера (Venue) вместо захардкоженного ZenAir —
// фоллбэк на COMPANY_INFO, если заведения нет (ADMIN/SUPER_ADMIN) или поле
// не заполнено. hours в Venue не заведены — общая константа для всех.
// useVenue() — живой запрос, а не снимок из /auth/login|refresh (см.
// hooks/useVenue.ts) — иначе лого/баннер, загруженные в ПУ, не появлялись
// здесь без повторного входа.
export function CompanyHeader() {
  const { data: venue } = useVenue();
  const name = venue?.name ?? COMPANY_INFO.name;
  const logoUrl = venue?.logoUrl ?? COMPANY_INFO.logoUrl;
  const phone = venue?.phone ?? COMPANY_INFO.phone;

  return (
    // Полоса фона на всю ширину, содержимое — в колонке max-w-md, как в
    // TopBar (см. комментарий там) — держит блок у края карточки контента,
    // а не у края широкого десктопного окна.
    <div className="border-b border-gray-200 bg-white px-4 py-2">
      <div className="mx-auto flex max-w-md items-center justify-between">
        <div className="flex items-center gap-2">
          <img src={logoUrl} alt="" className="h-6 w-6" />
          <span className="text-sm font-medium text-gray-700">{name}</span>
        </div>
        <div className="text-right text-xs text-gray-600">
          <p className="font-medium">{phone}</p>
          <p>{COMPANY_INFO.hours}</p>
        </div>
      </div>
    </div>
  );
}
