// Where the storefront and admin find the Drop Step API (the dropstep-backend repo).
//
// ''  -> same origin. Use this when your host forwards /api and /uploads to the backend
//        (the local dev server does this, and so do Vercel/Netlify rewrites).
// 'https://api.yourdomain.com' -> call the backend directly. Add this site's address to
//        CLIENT_ORIGINS in the backend's .env.
window.DROPSTEP_CONFIG = {
  apiUrl: ''
};
