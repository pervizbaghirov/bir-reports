/*
 * Manager notification sent when a protected page is deleted.
 * Delivered through FormSubmit (https://formsubmit.co). The very first request sends an
 * activation email to managerEmail; notifications are delivered once that link is confirmed.
 */

const NOTIFY = {
  managerEmail: 'perviz.baghir@gmail.com',
  subject: 'Bir Reports: protected page deleted',
};

const notificationText = ({ userName, pageName }) =>
  `User ${userName} deleted the protected page "${pageName}" from the presentation.`;

async function notifyManager(details) {
  const res = await fetch(`https://formsubmit.co/ajax/${NOTIFY.managerEmail}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      _subject: NOTIFY.subject,
      _template: 'basic',
      _captcha: 'false',
      Notification: notificationText(details),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || String(data.success) !== 'true') {
    const error = new Error(data.message || `Notification failed: ${res.status}`);
    error.needsActivation = /activat/i.test(data.message || '');
    throw error;
  }
}
