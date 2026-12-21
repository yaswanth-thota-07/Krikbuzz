// Sends push messages through the browser makers' push services. Needs a VAPID key
// pair, which proves to those services who is sending. Create one: npm run keys:push
import { sendNotification } from 'web-push';

const GONE = new Set([404, 410]);

// Returns a function that sends `payload` to one device. It resolves to false if the
// device has unsubscribed, and throws if the message could not be sent.
// Tests replace `deliver`.
export function createPushSender({ publicKey, privateKey, subject }, deliver = sendNotification) {
  return async function send({ endpoint, keys }, payload) {
    try {
      await deliver({ endpoint, keys }, JSON.stringify(payload), {
        vapidDetails: { subject, publicKey, privateKey },
        TTL: 120, // a wicket is old news after two minutes, so do not deliver it later
        urgency: 'high',
        timeout: 5000,
      });
      return true;
    } catch (err) {
      if (GONE.has(err.statusCode)) return false;
      throw err;
    }
  };
}
