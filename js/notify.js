/*
 * Email sent to the manager, for information only, when a protected page is deleted.
 * Delivered through Web3Forms (https://web3forms.com). The access key belongs to the manager's
 * address (reportsbir1@gmail.com): every email goes there. It is public by design, not a secret.
 */

const NOTIFY = {
  endpoint: 'https://api.web3forms.com/submit',
  accessKey: '3a88768e-60a3-4456-ab54-c83a49dc1988',
  subject: 'Bir Reports: protected page deleted',
  fromName: 'Bir Reports',
};

// 08.12.2026, 14:35
const formatDateTime = (date) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const notificationText = ({ userName, pageName, pageNo, reportName, date = new Date() }) => [
  'Hello,',
  `${userName} deleted the protected page "${pageName}" (page ${pageNo}) from the report "${reportName || 'Untitled report'}".`,
  `Date and time: ${formatDateTime(date)}`,
  'This is an automatic notification from Bir Reports.',
].join('\n\n');

async function notifyManager(details) {
  const res = await fetch(NOTIFY.endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      access_key: NOTIFY.accessKey,
      subject: NOTIFY.subject,
      from_name: NOTIFY.fromName,
      message: notificationText(details),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.message || `Notification failed: ${res.status}`);
}
