import 'server-only';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

export const env = {
  get supabaseUrl() {
    return required('NEXT_PUBLIC_SUPABASE_URL');
  },
  get supabasePublishableKey() {
    return required('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
  },
  get supabaseSecretKey() {
    return required('SUPABASE_SECRET_KEY');
  },
  get siteUrl() {
    return (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  },
  get orderAccessSecret() {
    const value = required('ORDER_ACCESS_SECRET');
    if (process.env.NODE_ENV === 'production' && (value === 'change-me' || value.length < 32)) {
      throw new Error('ORDER_ACCESS_SECRET must be a long random string in production.');
    }
    return value;
  },
  get cronSecret() {
    return process.env.CRON_SECRET ?? '';
  },
  get resendApiKey() {
    return process.env.RESEND_API_KEY ?? '';
  },
  get emailFrom() {
    return process.env.EMAIL_FROM ?? 'Fihaara <orders@example.mv>';
  },
  get orderAlertEmails() {
    return (process.env.ORDER_ALERT_EMAILS ?? '')
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean);
  },
  get turnstileSecret() {
    return process.env.TURNSTILE_SECRET_KEY ?? '';
  },
  get isProduction() {
    return process.env.NODE_ENV === 'production';
  },
};
