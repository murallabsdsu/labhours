// Usage: EMAIL=student@school.edu node scripts/verify-user.mjs
// Marks one account's email as verified (use only after you have confirmed the address belongs to that student).
import admin from "firebase-admin";
const email = (process.env.EMAIL || "").trim().toLowerCase();
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { console.error("Enter a valid email address."); process.exit(1); }
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
try {
  const u = await admin.auth().getUserByEmail(email);
  if (u.emailVerified) { console.log("Already verified:", email); process.exit(0); }
  await admin.auth().updateUser(u.uid, { emailVerified: true });
  console.log("Verified:", email, "- the student can click 'I verified my email' on the page now.");
} catch (e) {
  if (e.code === "auth/user-not-found") console.error("No account with that email. The student has not created an account yet, or used a different address.");
  else console.error("Failed:", e.message);
  process.exit(1);
}
