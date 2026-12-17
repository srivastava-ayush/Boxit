import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { usernameBaseFromEmail } from "../src/utils/username";

describe("usernameBaseFromEmail", () => {
  test("uses the sanitized local part of the email", () => {
    assert.equal(usernameBaseFromEmail("Boxer.One+test@example.com"), "boxer_one_test");
    assert.equal(usernameBaseFromEmail("fighter_42@example.com"), "fighter_42");
  });

  test("truncates to 20 characters", () => {
    const base = usernameBaseFromEmail("averyveryveryverylongname@example.com");
    assert.equal(base.length, 20);
    assert.match(base, /^[a-z0-9_]{3,20}$/);
  });

  test("pads short local parts to a valid username", () => {
    for (const email of ["a@example.com", "ab@example.com", "___@example.com"]) {
      const base = usernameBaseFromEmail(email);
      assert.match(base, /^[a-z0-9_]{3,20}$/);
    }
    assert.equal(usernameBaseFromEmail("___@example.com"), "boxer");
  });
});
