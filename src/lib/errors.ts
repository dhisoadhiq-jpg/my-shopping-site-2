// Turns database error codes into messages people can act on.

const MESSAGES: Record<string, string> = {
  EMPTY_CART: 'Your cart is empty.',
  TOO_MANY_ITEMS: 'Too many different items in one order. Please split it into two orders.',
  BAD_QUANTITY: 'Please check the quantities in your cart.',
  BAD_DELIVERY_AREA: 'Please choose a delivery area.',
  ORDER_NOT_FOUND: 'Order not found.',
  SLIP_NOT_ALLOWED: 'A slip can no longer be uploaded for this order.',
  REASON_REQUIRED: 'Please choose a reason.',
  NOTE_REQUIRED: 'Please add a note.',
  NO_SLIP: 'This order has no bank slip to approve.',
  ORDER_CLOSED: 'This order is closed and cannot be changed.',
  BAD_CHANGE: 'Enter a non-zero amount.',
  BAD_REASON: 'Choose a valid reason.',
  STOCK_BELOW_ZERO: 'Stock cannot go below zero.',
  VARIANT_NOT_FOUND: 'Variant not found.',
  CANNOT_CHANGE_SELF: 'You cannot change your own access.',
  LAST_SUPER_ADMIN: 'There must always be at least one active Super Admin.',
  BAD_ROLE: 'Unknown role.',
  USE_STAFF_SCREEN: 'This is a staff account. Change it from Users & roles.',
  FORBIDDEN: 'You do not have permission to do that.',
};

export function friendlyError(message: string | undefined | null): string {
  if (!message) return 'Something went wrong. Please try again.';
  const [code, ...rest] = message.split(':');
  const detail = rest.join(':').trim();
  if (code === 'OUT_OF_STOCK') return `Not enough stock: ${detail}. Please update your cart.`;
  if (code === 'UNAVAILABLE') return `${detail} is no longer available. Please remove it from your cart.`;
  if (code === 'BAD_TRANSITION') return `That status change is not allowed (${detail.replace(/_/g, ' ')}).`;
  if (code === 'FORBIDDEN' && detail) return detail.charAt(0).toUpperCase() + detail.slice(1) + '.';
  if (MESSAGES[code]) return MESSAGES[code];
  if (/duplicate key value.*sku/i.test(message)) return 'That SKU is already used by another variant.';
  if (/duplicate key value.*slug/i.test(message)) return 'That URL slug is already in use.';
  if (/duplicate key value.*options/i.test(message)) return 'Two variants have the same option values.';
  if (/foreign key/i.test(message)) return 'This item is still in use and cannot be removed. Archive it instead.';
  if (/violates check constraint/i.test(message)) return 'Some values are not valid. Please check the form.';
  if (/row-level security|permission denied/i.test(message)) return MESSAGES.FORBIDDEN;
  console.error('Unmapped error:', message);
  return 'Something went wrong. Please try again.';
}

export type ActionState = {
  ok?: boolean;
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string>;
  /** Submitted values, so a form can show them again after an error. */
  values?: Record<string, string>;
};

/** Text fields from a form, for returning with an error (never passwords or tokens). */
export function formValues(formData: FormData, skip: string[] = []): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of formData.entries()) {
    if (typeof v !== 'string' || k.startsWith('$') || k.startsWith('cf-') || /password/i.test(k) || skip.includes(k)) continue;
    out[k] = v.slice(0, 2000);
  }
  return out;
}
