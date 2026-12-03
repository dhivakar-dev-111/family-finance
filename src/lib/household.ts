export const allowedHouseholdEmails = String(import.meta.env.VITE_ALLOWED_EMAILS ?? '')
  .split(',')
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean)
