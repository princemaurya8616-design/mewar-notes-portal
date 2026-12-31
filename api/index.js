import app from '../server/src/index.js';

export default function handler(req, res) {
  try {
    return app(req, res);
  } catch (err) {
    console.error('[Vercel API Invocation Error]', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Server invocation failed. Please try again.' });
    }
  }
}
