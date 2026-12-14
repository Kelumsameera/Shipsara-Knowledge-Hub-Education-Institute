// Keeps the isolated website open for a look by hand: pnpm test:web hold  (Ctrl+C ends it and drops the database).
console.log('Open', process.env.WEB, '- sign in with the demo users of prisma/seed.ts'); setInterval(() => {}, 60_000);
