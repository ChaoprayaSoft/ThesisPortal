/**
 * Google Apps Script - ThesisPortal Email Dispatcher
 *
 * Instructions:
 * 1. Go to https://script.google.com/ and create a New Project using prasertsak.t@cit.kmutnb.ac.th
 * 2. Replace the contents of Code.gs with this file
 * 3. Change API_SECRET below to your own secret passphrase (matching GOOGLE_APPS_SCRIPT_SECRET in .env.local)
 * 4. Click "Deploy" > "New deployment"
 *    - Type: "Web app"
 *    - Description: "ThesisPortal Email Dispatcher"
 *    - Execute as: "Me (prasertsak.t@cit.kmutnb.ac.th)"
 *    - Who has access: "Anyone"
 * 5. Click "Deploy", authorize Google permissions.
 * 6. Copy the "Web app URL" (ends in /exec) and paste it into GOOGLE_APPS_SCRIPT_URL in your .env.local and Vercel.
 */

// Shared secret passphrase to prevent unauthorized usage
const API_SECRET = "thesisportal";

/**
 * Handle HTTP GET - Allows visiting the Web App URL in your browser to verify it's online
 */
function doGet(e) {
  return ContentService.createTextOutput(JSON.stringify({
    status: "ok",
    message: "ThesisPortal Mailer Web App is running active on prasertsak.t@cit.kmutnb.ac.th!",
    timestamp: new Date().toISOString()
  })).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Handle HTTP POST - Dispatches the email via GmailApp
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return ContentService.createTextOutput(JSON.stringify({
        success: false,
        error: "Missing request payload"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // Decode payload safely with UTF-8
    let rawString = "";
    if (e.postData.contentsAsBlob) {
      rawString = e.postData.contentsAsBlob.getDataAsString("UTF-8");
    } else {
      rawString = e.postData.contents;
    }

    const payload = JSON.parse(rawString);
    const { secret, to, subject, html } = payload;

    // Verify secret
    if (API_SECRET && secret !== API_SECRET) {
      return ContentService.createTextOutput(JSON.stringify({
        success: false,
        error: "Unauthorized: Invalid secret key"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (!to || !subject || !html) {
      return ContentService.createTextOutput(JSON.stringify({
        success: false,
        error: "Missing required fields: to, subject, or html"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // Send email via MailApp with explicit replyTo directing all replies to dead-end no-reply
    // (Note: We do NOT use noReply: true because Google Workspace ignores replyTo when noReply is active,
    // and Google would otherwise route replies via 3_o3yagw... back to your inbox).
    MailApp.sendEmail({
      to: to,
      subject: subject,
      htmlBody: html,
      name: "ThesisPortal System (No-Reply)",
      replyTo: "no-reply@cit.kmutnb.ac.th"  // Forces any reply or auto-reply to drop/bounce away from your personal inbox
    });

    return ContentService.createTextOutput(JSON.stringify({
      success: true,
      recipient: to,
      dispatchedAt: new Date().toISOString()
    })).setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: error.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Run this function directly inside Google Apps Script (click ▶️ Run)
 * to trigger Google's one-time "Review Permissions" authorization prompt for MailApp!
 */
function testMail() {
  const email = Session.getActiveUser().getEmail() || "prasertsak.t@cit.kmutnb.ac.th";
  MailApp.sendEmail({
    to: email,
    subject: "[ThesisPortal] Authorization Test 🎓",
    htmlBody: "<p>MailApp permission is granted! Emojis and Thai work: ทดสอบ 🎓🚀</p>",
    name: "ThesisPortal System (No-Reply)",
    replyTo: "no-reply@cit.kmutnb.ac.th"
  });
  Logger.log("✅ MailApp permission authorized successfully!");
}

