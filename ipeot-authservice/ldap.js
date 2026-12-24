import { Client, EqualityFilter, InvalidCredentialsError } from "ldapts";

const one = (value) => String([].concat(value ?? [])[0] ?? "");

export function ldapEscapeFilter(value) {
  return String(value).replace(/[\\*()\u0000]/g, (char) => `\\${char.charCodeAt(0).toString(16).padStart(2, "0")}`);
}

export function normalizeLdapUsername(username) {
  return String(username || "").split("\\").pop().split("@")[0].trim();
}

export function ldapServerUrl() {
  return String(process.env.AD_SERVER || process.env.LDAP_URL || "").trim();
}

export function ldapConfigured() {
  return Boolean(ldapServerUrl());
}

function envFlag(name, fallback) {
  const value = process.env[name];
  if (value == null || value === "") return fallback;
  return String(value).toLowerCase() === "true";
}

export class LdapError extends Error {
  constructor(kind, cause) {
    super(kind);
    this.kind = kind;
    this.cause = cause;
  }
}

function isInvalid(err) {
  return err instanceof InvalidCredentialsError || err?.name === "InvalidCredentialsError" || err?.code === 49;
}

function tlsOptions(url) {
  let hostname = "";
  try {
    hostname = new URL(url).hostname;
  } catch {
    throw new LdapError("unavailable");
  }
  return {
    rejectUnauthorized: envFlag("LDAP_VERIFY_SSL", true),
    servername: hostname,
  };
}

function openClient(url) {
  const useSsl = envFlag("LDAP_USE_SSL", url.startsWith("ldaps:"));
  return new Client({
    url,
    timeout: 10000,
    connectTimeout: 5000,
    tlsOptions: useSsl || url.startsWith("ldaps:") ? tlsOptions(url) : undefined,
  });
}

async function prepareClient(client, url) {
  const useSsl = envFlag("LDAP_USE_SSL", url.startsWith("ldaps:"));
  const startTls = envFlag("LDAP_START_TLS", url.startsWith("ldap:") && !useSsl);
  if (!useSsl && startTls && url.startsWith("ldap:")) {
    await client.startTLS(tlsOptions(url));
  }
}

/** Bind as CPF@LDAP_UPN_SUFFIX when that suffix is set. */
export function ldapBindName(user) {
  const suffix = String(process.env.LDAP_UPN_SUFFIX || "").trim();
  if (suffix) return `${user}@${suffix}`;
  const netbios = String(process.env.LDAP_NETBIOS_DOMAIN || "").trim();
  if (netbios) return `${netbios}\\${user}`;
  return user;
}

function entryValue(entry, attribute) {
  if (!entry) return "";
  const direct = entry[attribute];
  if (direct != null) return one(direct);
  const key = Object.keys(entry).find((name) => name.toLowerCase() === attribute.toLowerCase());
  return key ? one(entry[key]) : "";
}

/** Sign in by binding as the user. No service account is used. */
export async function authenticateLdap(username, password) {
  const user = normalizeLdapUsername(username);
  // AD treats an empty password as an anonymous bind, which "succeeds".
  if (!user || !password) throw new LdapError("invalid");
  const url = ldapServerUrl();
  if (!url || !process.env.LDAP_BASE_DN) throw new LdapError("unavailable");
  const client = openClient(url);
  try {
    await prepareClient(client, url);
    await client.bind(ldapBindName(user), password);
    const { searchEntries } = await client.search(process.env.LDAP_BASE_DN, {
      scope: "sub",
      filter: new EqualityFilter({ attribute: "sAMAccountName", value: user }),
      attributes: ["sAMAccountName", "displayName", "mail"],
    });
    const entry = searchEntries[0];
    if (!entry) throw new LdapError("invalid");
    return {
      username: entryValue(entry, "sAMAccountName") || user,
      name: entryValue(entry, "displayName"),
      email: entryValue(entry, "mail"),
    };
  } catch (err) {
    if (err instanceof LdapError) throw err;
    if (isInvalid(err)) throw new LdapError("invalid", err);
    throw new LdapError("unavailable", err);
  } finally {
    await client.unbind().catch(() => {});
  }
}

const DIRECTORY_FIELDS = {
  cpf: () => process.env.LDAP_CPF_ATTRIBUTE || "sAMAccountName",
  name: () => "displayName",
  cn: () => "cn",
  designation: () => "title",
  department: () => "department",
  place: () => "physicalDeliveryOfficeName",
  company: () => "company",
  email: () => "mail",
  mobile: () => "mobile",
  phone: () => "telephoneNumber",
};

/** Directory listing binds as the signed-in administrator. No service account is used. */
export function directoryConfigured() {
  return Boolean(ldapConfigured() && process.env.LDAP_BASE_DN);
}

/** People in the directory whose CPF starts with, or whose name contains, the text. At most 25. */
export async function searchDirectory(text, username, password) {
  const user = normalizeLdapUsername(username);
  if (!user || !password) throw new LdapError("invalid");
  if (!directoryConfigured()) throw new LdapError("unavailable");
  const term = ldapEscapeFilter(String(text).trim());
  const cpfAttr = DIRECTORY_FIELDS.cpf();
  const template = process.env.LDAP_DIRECTORY_FILTER
    || `(&(objectClass=user)(|(${cpfAttr}={{q}}*)(employeeID={{q}})(displayName=*{{q}}*)(cn=*{{q}}*)))`;
  const filter = template.replaceAll("{{q}}", term);
  const attributes = [...new Set(Object.values(DIRECTORY_FIELDS).map((field) => field()))];
  const url = ldapServerUrl();
  const client = openClient(url);
  try {
    await prepareClient(client, url);
    await client.bind(ldapBindName(user), password);
    const { searchEntries } = await client.search(process.env.LDAP_BASE_DN, {
      scope: "sub",
      filter,
      attributes,
      sizeLimit: 25,
    });
    const people = [];
    for (const entry of searchEntries) {
      const cpf = entryValue(entry, cpfAttr);
      if (!cpf) continue;
      people.push({
        cpf,
        name: entryValue(entry, "displayName") || entryValue(entry, "cn") || cpf,
        designation: entryValue(entry, "title") || null,
        department: entryValue(entry, "department") || null,
        place: entryValue(entry, "physicalDeliveryOfficeName") || null,
        company: entryValue(entry, "company") || null,
        email: entryValue(entry, "mail") || null,
        mobile: entryValue(entry, "mobile") || entryValue(entry, "telephoneNumber") || null,
      });
    }
    return people;
  } catch (err) {
    if (err instanceof LdapError) throw err;
    if (err?.name === "SizeLimitExceededError") return [];
    throw new LdapError("unavailable", err);
  } finally {
    await client.unbind().catch(() => {});
  }
}
