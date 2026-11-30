/** E2E credentials must be supplied by the isolated test environment. */
export function e2eCredentials(): { email: string; password: string } {
  const email = process.env.E2E_EMAIL ?? process.env.DEMO_EMAIL;
  const password = process.env.E2E_PASSWORD ?? process.env.DEMO_PASSWORD;
  if (!email || !password) {
    throw new Error("E2E_EMAIL and E2E_PASSWORD must be set for the isolated test account.");
  }
  return { email, password };
}
