import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { SignJWT } from "jose";
import { createSessionToken, sessionRenewalDelay, verifySessionToken } from "../../src/lib/session-token";

process.env.SESSION_SECRET = randomBytes(32).toString("hex");
const day = 86_400;
const user = { userId: 18, companyId: 2, sessionVersion: 3, mustChangePassword: true };

async function signedAt(age: number, lifetime: number) {
  const issued = Math.floor(Date.now() / 1000) - age;
  return new SignJWT(user)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(issued)
    .setExpirationTime(issued + lifetime)
    .sign(new TextEncoder().encode(process.env.SESSION_SECRET));
}

test("a fresh session persists across visits and schedules a later renewal", async () => {
  const claims = await verifySessionToken(await createSessionToken(user));
  assert.ok(claims);
  assert.equal(claims.exp - claims.iat, 400 * day);
  assert.ok(sessionRenewalDelay(claims)! > (day - 60) * 1000);
  assert.equal(claims.sessionVersion, user.sessionVersion);
  assert.equal(claims.mustChangePassword, true);
});

test("eligible legacy and persistent sessions renew while valid", async () => {
  for (const [age, lifetime] of [[6 * day, 7 * day], [2 * day, 400 * day]]) {
    const claims = await verifySessionToken(await signedAt(age, lifetime));
    assert.ok(claims);
    assert.equal(sessionRenewalDelay(claims), 0);
  }
});

test("an expired session is rejected and a deliberately short session stays short", async () => {
  assert.equal(await verifySessionToken(await signedAt(8 * day, 7 * day)), null);
  const short = await verifySessionToken(await signedAt(10, 900));
  assert.ok(short);
  assert.equal(sessionRenewalDelay(short), null);
});
