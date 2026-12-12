export type UserRole = "client" | "admin" | "super_admin";
export type AccountStatus = "pending" | "approved" | "rejected" | "disabled" | "banned";

export type PublicUser = {
  id: string;
  firstName: string;
  surname: string;
  email: string;
  phone: string;
  companyName: string;
  role: UserRole;
  status: AccountStatus;
  totalPoints: number;
  createdAt: string;
};

export type SignupInput = {
  phone: string;
  companyName: string;
  firstName: string;
  surname: string;
  email: string;
};

export type PublicGift = {
  id: string;
  name: string;
  pointsRequired: number;
  imageUrl: string;
  active: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type AdminGift = PublicGift & { valueTnd: number };

export type PublicAd = {
  id: string;
  title: string;
  imageUrl: string;
  imageUrlDesktop: string;
  imageUrlMobile: string;
  linkUrl: string;
  active: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type PublicProduct = {
  id: string;
  reference: string;
  name: string;
  imageUrl: string;
  unit: string;
  rollsPerPalette: number;
};

export type InvoiceStatus = "pending" | "approved" | "rejected";

export type PublicInvoice = {
  id: string;
  userId: string;
  userName?: string;
  companyName?: string;
  distributor: string;
  invoiceDate: string;
  products: Array<{
    productId: string;
    productName: string;
    productReference: string;
    distributor: string;
    quantity: number;
  }>;
  fileUrl: string;
  fileUrls: string[];
  status: InvoiceStatus;
  pointsAwarded: number;
  reference: string;
  adminNote: string;
  clientProblemReport: string;
  createdAt: string;
  updatedAt: string;
};

export type AdminInvoice = PublicInvoice & {
  billedAmountCents?: number;
};

export type PointEntryType = "invoice" | "redemption" | "redemption_refund" | "avoir" | "case_deduction";

export type PublicPointEntry = {
  id: string;
  points: number;
  type: PointEntryType;
  label: string;
  invoiceId?: string;
  giftRedemptionId?: string;
  year?: number;
  expiresOn?: string;
  createdAt: string;
};

export type PointsSummary = {
  balance: number;
  expiryByYear: Array<{ year: number; jetons: number; expiresOn: string }>;
  currentPalier: string;
  nextPalier: string | null;
  rollsRemaining: number | null;
  redemptionUnavailable: boolean;
};

export type PublicAvoir = {
  id: string;
  originalInvoiceId: string;
  originalInvoiceReference: string;
  reference: string;
  fileUrls: string[];
  status: InvoiceStatus;
  products: Array<{ productName: string; quantityRolls: number }>;
  pointsAdjustment: number;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
};

export type AdminAvoir = PublicAvoir & {
  userId: string;
  userName?: string;
  companyName?: string;
  creditedAmountCents?: number;
  originalBilledAmountCents?: number;
  originalProducts: Array<{
    productId: string;
    productName: string;
    productReference: string;
    quantityRolls: number;
  }>;
};

export type AdminProduct = PublicProduct & {
  indicativePriceCents: number;
  coefficientBps: number;
  active: boolean;
};

export type AdminPointFollowUpCase = {
  id: string;
  partnerName: string;
  companyName: string;
  email: string;
  avoirId: string;
  avoirReference: string;
  originalInvoiceId: string;
  originalInvoiceReference: string;
  redemptions: Array<{ id: string; reference: string; giftName: string }>;
  missingPoints: number;
  status: "open" | "resolved";
  createdAt: string;
};

export type RedemptionStatus = "en_cours" | "claimed" | "cancelled";

export type PublicGiftRedemption = {
  id: string;
  userId: string;
  userName?: string;
  companyName?: string;
  giftId: string;
  giftName: string;
  pointsSpent: number;
  reference: string;
  status: RedemptionStatus;
  createdAt: string;
  updatedAt: string;
};

export type PublicAdminAuditLog = {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  metadata: Record<string, unknown>;
  createdAt: string;
};
