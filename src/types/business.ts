export type Language = 'en' | 'te' | 'hi';

export type PageRoute =
  | 'landing'
  | 'auth'
  | 'dashboard'
  | 'voice-workspace'
  | 'sales'
  | 'customers'
  | 'inventory'
  | 'reports'
  | 'reminders'
  | 'transactions'
  | 'settings';

export type VoiceState =
  | 'IDLE'
  | 'LISTENING'
  | 'PROCESSING'
  | 'ASSISTANT_SPEAKING'
  | 'INTERRUPTED'
  | 'CONFIRMATION'
  | 'CLARIFICATION'
  | 'EXECUTING'
  | 'SUCCESS'
  | 'ERROR';

export type LiveConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'fallback';

export type GeminiVoiceName = 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';

export type DataSource = 'voice' | 'manual' | 'demo';

export type PaymentMethod = 'cash' | 'upi' | 'card' | 'credit' | 'other';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  preferredLanguage: Language;
  activeBusinessId: string;
  voiceResponseEnabled: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Business {
  id: string;
  ownerId: string;
  userId: string;
  name: string;
  businessType: string;
  currency: 'INR';
  defaultLanguage: Language;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Sale {
  id: string;
  businessId: string;
  userId: string;
  amount: number;
  description: string;
  productName: string;
  quantity: number;
  paymentMethod: PaymentMethod;
  saleDate: string;
  source: DataSource;
  clientRequestId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Customer {
  id: string;
  businessId: string;
  userId: string;
  name: string;
  nameLower: string;
  phone: string;
  notes: string;
  totalCredit: number;
  totalRepaid: number;
  outstandingBalance: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CreditTransaction {
  id: string;
  businessId: string;
  userId: string;
  customerId: string;
  customerName: string;
  type: 'credit' | 'repayment';
  amount: number;
  note: string;
  transactionDate: string;
  source: DataSource;
  clientRequestId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Product {
  id: string;
  businessId: string;
  userId: string;
  name: string;
  nameLower: string;
  unit: string;
  quantity: number;
  minStockLevel: number;
  unitPrice: number;
  category: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InventoryTransaction {
  id: string;
  businessId: string;
  userId: string;
  productId: string;
  productName: string;
  type: 'add' | 'remove' | 'adjust';
  quantityDelta: number;
  resultingQuantity: number;
  note: string;
  source: DataSource;
  clientRequestId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Reminder {
  id: string;
  businessId: string;
  userId: string;
  title: string;
  dueDate: string;
  dueTime: string;
  status: 'pending' | 'completed';
  source: DataSource;
  clientRequestId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ConversationLog {
  id: string;
  businessId: string;
  userId: string;
  role: 'user' | 'assistant';
  transcript: string;
  language: Language;
  intent: string;
  status: 'pending_confirmation' | 'confirmed' | 'cancelled' | 'answered' | 'error';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type VoiceIntentType =
  | 'record_sale'
  | 'add_credit'
  | 'record_repayment'
  | 'add_stock'
  | 'remove_stock'
  | 'query_report'
  | 'create_reminder'
  | 'clarification_needed'
  | 'unknown';

export type ClarificationType =
  | 'none'
  | 'amount'
  | 'customer'
  | 'product'
  | 'time'
  | 'unrecognized';

export interface ParsedVoiceIntent {
  intent: VoiceIntentType;
  confidence: 'high' | 'medium' | 'low';
  needsConfirmation: boolean;
  needsClarification: boolean;
  clarificationType: ClarificationType;
  amount: number;
  customerName: string;
  productName: string;
  quantity: number;
  unit: string;
  paymentMethod: PaymentMethod;
  date: string;
  time: string;
  reminderTitle: string;
  reportMetric:
    | 'today_sales'
    | 'yesterday_sales'
    | 'weekly_sales'
    | 'monthly_sales'
    | 'total_credit'
    | 'customer_balance'
    | 'total_inventory'
    | 'low_stock'
    | 'best_selling'
    | 'summary'
    | 'none';
  detectedLanguage: Language;
  responseLanguage: Language;
  confirmationPrompt: string;
  spokenReply: string;
  summaryLabel: string;
}

export interface PendingVoiceConfirmation {
  clientRequestId: string;
  originalTranscript: string;
  parsed: ParsedVoiceIntent;
  assistantLogId?: string;
  liveCallId?: string;
  sourceMode?: 'live' | 'text';
}
