const webpush = require('web-push');
const cron = require('node-cron');
const { query, execute } = require('../db/connection');

webpush.setVapidDetails(
  process.env.VAPID_EMAIL || 'mailto:admin@leadslms.com',
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

async function sendPushToUser(userId, payload) {
  const subs = await query('SELECT * FROM push_subscriptions WHERE user_id = ?', [userId]);
  if (!subs.length) return;
  const results = await Promise.allSettled(subs.map(sub => {
    const pushSub = { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } };
    return webpush.sendNotification(pushSub, JSON.stringify(payload));
  }));
  for (let i = 0; i < results.length; i++) {
    if (results[i].status === 'rejected') {
      const code = results[i].reason && results[i].reason.statusCode;
      if (code === 410 || code === 404) {
        await execute('DELETE FROM push_subscriptions WHERE id = ?', [subs[i].id]).catch(() => {});
      }
    }
  }
}

function startNotificationCron() {
  cron.schedule('* * * * *', async () => {
    try {
      const now = new Date();
      const today = now.toISOString().split('T')[0];
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const currentTime = `${hh}:${mm}:00`;
      const nextMinute = new Date(now.getTime() + 60000);
      const nhh = String(nextMinute.getHours()).padStart(2, '0');
      const nmm = String(nextMinute.getMinutes()).padStart(2, '0');
      const nextTime = `${nhh}:${nmm}:00`;

      const dueLeads = await query(`
        SELECT l.id, l.full_name, l.next_followup_time, l.assigned_to, l.status,
               p.name AS project_name
        FROM leads l
        LEFT JOIN projects p ON l.project_id = p.id
        WHERE l.next_followup_date = ?
          AND l.next_followup_time >= ?
          AND l.next_followup_time < ?
          AND l.followup_notified = false
          AND l.assigned_to IS NOT NULL
      `, [today, currentTime, nextTime]);

      for (const lead of dueLeads) {
        await sendPushToUser(lead.assigned_to, {
          type: 'followup',
          title: '⏰ Follow-up Reminder',
          body: `${lead.full_name} · ${lead.project_name || 'Lead'} · ${lead.status}`,
          url: `/leads/${lead.id}`
        });
        await execute('UPDATE leads SET followup_notified = true WHERE id = ?', [lead.id]);
      }

      const dueTracks = await query(`
        SELECT lst.id, lst.lead_id, lst.staff_id, lst.next_followup_time,
               l.full_name, lst.status AS track_status, l.status AS lead_status,
               p.name AS project_name
        FROM lead_staff_tracks lst
        JOIN leads l ON l.id = lst.lead_id
        LEFT JOIN projects p ON l.project_id = p.id
        WHERE lst.next_followup_date = ?
          AND lst.next_followup_time >= ?
          AND lst.next_followup_time < ?
          AND lst.followup_notified = false
      `, [today, currentTime, nextTime]);

      for (const track of dueTracks) {
        await sendPushToUser(track.staff_id, {
          type: 'followup',
          title: '⏰ Follow-up Reminder',
          body: `${track.full_name} · ${track.project_name || 'Lead'} · ${track.track_status || track.lead_status}`,
          url: `/leads/${track.lead_id}`
        });
        await execute('UPDATE lead_staff_tracks SET followup_notified = true WHERE id = ?', [track.id]);
      }
    } catch (err) {
      console.error('Notification cron error:', err.message);
    }
  });
  console.log('Push notification cron started (every minute)');
}

module.exports = { sendPushToUser, startNotificationCron };
