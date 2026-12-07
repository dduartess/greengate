import { db } from "./db";

export function displayName(user?: { id?: string; name?: string }) {
  const first = db.find(user.id);
  return first.name;
}
