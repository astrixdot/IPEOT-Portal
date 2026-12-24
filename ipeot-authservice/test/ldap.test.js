import assert from "node:assert/strict";
import test from "node:test";
import bcrypt from "bcryptjs";
import { ldapBindName, ldapEscapeFilter, normalizeLdapUsername } from "../ldap.js";

const SEED_HASH = "$2b$10$RVTpuEZC4SU11hC4FcQY6.CYyZQBYjyXi8vcnXhtDm.fLM8FLOIYi";

test("development seed hash matches the documented password", async () => {
  assert.equal(await bcrypt.compare("Ipeot@123", SEED_HASH), true);
  assert.equal(await bcrypt.compare("nope", SEED_HASH), false);
});

test("ldap filter escape encodes reserved characters", () => {
  assert.equal(ldapEscapeFilter("100001"), "100001");
  assert.equal(ldapEscapeFilter("a*b"), "a\\2ab");
  assert.equal(ldapEscapeFilter("(cn)"), "\\28cn\\29");
});

test("ldap username drops a domain prefix or suffix", () => {
  assert.equal(normalizeLdapUsername("ONGCGROUP\\100010"), "100010");
  assert.equal(normalizeLdapUsername("100010@ONGC.ONGCGroup.co.in"), "100010");
  assert.equal(normalizeLdapUsername(" 100010 "), "100010");
});

test("ldap bind uses the UPN suffix when it is set", () => {
  const previousSuffix = process.env.LDAP_UPN_SUFFIX;
  const previousNetbios = process.env.LDAP_NETBIOS_DOMAIN;
  process.env.LDAP_UPN_SUFFIX = "ONGC.ONGCGroup.co.in";
  process.env.LDAP_NETBIOS_DOMAIN = "ONGCGROUP";
  try {
    assert.equal(ldapBindName("125735"), "125735@ONGC.ONGCGroup.co.in");
  } finally {
    if (previousSuffix == null) delete process.env.LDAP_UPN_SUFFIX;
    else process.env.LDAP_UPN_SUFFIX = previousSuffix;
    if (previousNetbios == null) delete process.env.LDAP_NETBIOS_DOMAIN;
    else process.env.LDAP_NETBIOS_DOMAIN = previousNetbios;
  }
});
