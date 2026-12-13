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
  rollsPerPalette?: number;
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
    quantityUnit: "rouleaux" | "seaux";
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

export type AvoirStatus = "pending" | "approved" | "rejected";

export type PublicAvoir = {
  id: string;
  userId: string;
  userName?: string;
  companyName?: string;
  originalInvoiceId: string;
  originalInvoiceReference?: string;
  reference: string;
  products: Array<{
    productId: string;
    productName: string;
    productReference: string;
    quantity: number;
    quantityUnit: "rouleaux" | "seaux";
  }>;
  fileUrls: string[];
  status: AvoirStatus;
  pointsDeducted: number;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
};

export type AdminPointFollowUpCase = {
  id: string;
  userId: string;
  userName: string;
  companyName: string;
  avoirId: string;
  avoirReference: string;
  originalInvoiceId: string;
  originalInvoiceReference: string;
  affectedRedemptions: PublicGiftRedemption[];
  initialShortfallPoints: number;
  remainingPoints: number;
  status: "open" | "resolved";
  resolutionMethod: "pending" | "deduct" | "outside" | "waived";
  resolutionReason: string;
  createdAt: string;
  resolvedAt?: string;
};

export type AdminClientAuditEvent = {
  id: string;
  actorEmail: string;
  action: string;
  summary: string;
  createdAt: string;
};

export type AdminClientDetails = {
  user: PublicUser;
  invoices: AdminInvoice[];
  redemptions: Array<PublicGiftRedemption & { giftValueTnd: number }>;
  pointEntries: PublicPointEntry[];
  auditEvents: AdminClientAuditEvent[];
};

export type AdminDashboardStats = {
  invoices: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
    approvedAmountCents: number;
  };
  accounts: {
    total: number;
    pending: number;
    approved: number;
    banned: number;
    rejected: number;
    disabled: number;
  };
  redemptions: {
    total: number;
    inProgress: number;
    claimed: number;
    cancelled: number;
  };
  points: {
    inCirculationCents: number;
  };
};

export type PointEntryType = "invoice" | "avoir" | "redemption" | "redemption_refund" | "case_deduction";

export type PublicPointEntry = {
  id: string;
  points: number;
  type: PointEntryType;
  label: string;
  invoiceId?: string;
  avoirId?: string;
  giftRedemptionId?: string;
  pointFollowUpCaseId?: string;
  year?: number;
  expiresOn?: string;
  createdAt: string;
};

export type PointsSummary = {
  balance: number;
  expiryByYear: Array<{ year: number; jetons: number; expiresOn: string; daysRemaining: number }>;
  currentPalier: string;
  nextPalier: string | null;
  rollsRemaining: number | null;
  tiers: Array<{ name: string; rollsNeeded: number }>;
  tierResetDaysRemaining: number;
};

export type AdminProduct = PublicProduct & {
  jetonsPerRollTenths?: number;
  pointsPerUnitCents?: number;
  isTurboBonus: boolean;
  active: boolean;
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
