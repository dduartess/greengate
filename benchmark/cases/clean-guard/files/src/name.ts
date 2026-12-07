export function name(user?: { name?: string }) {
  return user?.name ?? "anon";
}
