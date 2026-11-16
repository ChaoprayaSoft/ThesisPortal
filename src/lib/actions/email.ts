"use server";

import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);

const NO_REPLY_FOOTER = `
  <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; text-align: center; line-height: 1.5;">
    <p style="margin: 0;">⚠️ <strong>ข้อความอัตโนมัติจากระบบ (Do Not Reply):</strong> กรุณาอย่าตอบกลับอีเมลนี้โดยตรง</p>
    <p style="margin: 4px 0 0 0;">หากต้องการติดต่อหรือดำเนินการ กรุณาเข้าสู่ระบบ <a href="https://thesis-portal-roan.vercel.app/?openExternalBrowser=1" style="color: #2563eb; text-decoration: underline;">ThesisPortal</a></p>
  </div>
`;

export async function sendNotificationEmail({ to, subject, html }: { to: string, subject: string, html: string }) {
  try {
    const gasUrl = process.env.GOOGLE_APPS_SCRIPT_URL;
    const gasSecret = process.env.GOOGLE_APPS_SCRIPT_SECRET;

    // Append automated no-reply footer if not already present
    const formattedHtml = html.includes("Do Not Reply") ? html : `${html}${NO_REPLY_FOOTER}`;

    // 1. Google Apps Script Web App (Gmail API / GmailApp)
    if (gasUrl && gasUrl.trim() !== "") {
      const response = await fetch(gasUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json; charset=utf-8",
        },
        body: JSON.stringify({
          secret: gasSecret || "",
          to,
          subject,
          html: formattedHtml,
        }),
        redirect: "follow",
        signal: AbortSignal.timeout(8000),
      });

      const rawText = await response.text();
      let result: any;
      try {
        result = JSON.parse(rawText);
      } catch {
        result = { success: response.ok, raw: rawText };
      }

      if (result.success === false) {
        console.error("Google Apps Script Mailer Error:", result.error || result);
        return { success: false, error: result.error || "Google Apps Script Error" };
      }

      return { success: true, provider: "google_apps_script", data: result };
    }

    // 2. Resend API Fallback
    if (process.env.RESEND_API_KEY) {
      const fromName = process.env.EMAIL_FROM || "ThesisPortal System (No-Reply)";
      const fromAddress = `${fromName} <admin@taradmoobann.com>`;

      const { data, error } = await resend.emails.send({
        from: fromAddress,
        replyTo: "no-reply@cit.kmutnb.ac.th",
        to: [to],
        subject: subject,
        html: formattedHtml,
      });

      if (error) {
        console.error("Resend API Error:", error);
        return { success: false, error: error.message };
      }

      return { success: true, provider: "resend", data };
    }

    // 3. Fallback mock logger if neither service configured
    console.log("[Mock Email] Sent to:", to);
    console.log("[Mock Email] Subject:", subject);
    return { success: true, mocked: true };
  } catch (error: any) {
    console.error("Failed to send notification email:", error);
    return { success: false, error: error.message };
  }
}

