import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  TOKEN_PATTERN,
  forgotPasswordSchema,
  googleLoginSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailParamsSchema,
} from "../src/validation/auth.schema";

const validToken = "a".repeat(64);

describe("auth schemas", () => {
  test("register normalizes username and email", () => {
    const result = registerSchema.parse({
      username: "  Boxer_One ",
      email: "  User@Example.COM ",
      password: "password123",
    });
    assert.deepEqual(result, {
      username: "boxer_one",
      email: "user@example.com",
      password: "password123",
    });
  });

  test("register rejects bad usernames, emails and short passwords", () => {
    assert.equal(
      registerSchema.safeParse({ username: "ab", email: "a@b.co", password: "password123" }).success,
      false,
    );
    assert.equal(
      registerSchema.safeParse({ username: "has space", email: "a@b.co", password: "password123" }).success,
      false,
    );
    assert.equal(
      registerSchema.safeParse({ username: "boxer", email: "not-an-email", password: "password123" }).success,
      false,
    );
    assert.equal(
      registerSchema.safeParse({ username: "boxer", email: "a@b.co", password: "short" }).success,
      false,
    );
  });

  test("login stays lax for legacy usernames", () => {
    const result = loginSchema.parse({ username: "  Old Name!", password: "x" });
    assert.deepEqual(result, { username: "old name!", password: "x" });
    assert.equal(loginSchema.safeParse({ username: "", password: "x" }).success, false);
    assert.equal(loginSchema.safeParse({ username: "a", password: "" }).success, false);
  });

  test("google login requires a non-empty credential", () => {
    assert.equal(
      googleLoginSchema.safeParse({ credential: "a".repeat(100) }).success,
      true,
    );
    assert.equal(googleLoginSchema.safeParse({}).success, false);
    assert.equal(googleLoginSchema.safeParse({ credential: "" }).success, false);
    assert.equal(googleLoginSchema.safeParse({ credential: "short" }).success, false);
  });

  test("password reset and email verification require 64-char hex tokens", () => {
    assert.equal(TOKEN_PATTERN.test(validToken), true);
    assert.equal(resetPasswordSchema.safeParse({ token: validToken, newPassword: "password123" }).success, true);
    assert.equal(resetPasswordSchema.safeParse({ token: "abc", newPassword: "password123" }).success, false);
    assert.equal(verifyEmailParamsSchema.safeParse({ token: validToken }).success, true);
    assert.equal(verifyEmailParamsSchema.safeParse({ token: "z".repeat(64) }).success, false);
  });

  test("forgot password validates and normalizes email", () => {
    const result = forgotPasswordSchema.parse({ email: " A@B.CO " });
    assert.deepEqual(result, { email: "a@b.co" });
    assert.equal(forgotPasswordSchema.safeParse({ email: "nope" }).success, false);
  });
});
