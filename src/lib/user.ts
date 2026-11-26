export type AppUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  displayName: string | null;
  isAdmin: boolean;
  lastLoginAt: string | null;
};

export function userDisplayName(user: AppUser): string {
  if (user.displayName?.trim()) return user.displayName.trim();
  const fullName = `${user.firstName} ${user.lastName}`.trim();
  return fullName || user.email;
}
