export interface NpmrcCatalogRule {
  key: string;
  category:
    | "Registries & Scopes"
    | "Authentication"
    | "Install & Resolution"
    | "Network & Proxy"
    | "Publishing & Init"
    | "Paths & Cache"
    | "Logging & UI"
    | "pnpm / Yarn";
  type: "string" | "boolean" | "number" | "enum" | "secret" | "path";
  defaultValue?: string;
  enumValues?: string[];
  description: string;
  example?: string;
}

export const CATALOG_CATEGORIES: NpmrcCatalogRule["category"][] = [
  "Registries & Scopes",
  "Authentication",
  "Install & Resolution",
  "Network & Proxy",
  "Publishing & Init",
  "Paths & Cache",
  "Logging & UI",
  "pnpm / Yarn",
];

export const NPMRC_CATALOG: NpmrcCatalogRule[] = [
  // Registries & Scopes
  {
    key: "registry",
    category: "Registries & Scopes",
    type: "string",
    defaultValue: "https://registry.npmjs.org/",
    description: "The base URL of the npm registry.",
    example: "https://registry.npmjs.org/",
  },
  {
    key: "@scope:registry",
    category: "Registries & Scopes",
    type: "string",
    description: "Associate an @scope with a specific registry URL (replace @scope).",
    example: "https://npm.pkg.github.com",
  },
  {
    key: "always-auth",
    category: "Registries & Scopes",
    type: "boolean",
    defaultValue: "false",
    description:
      "Force npm to always require authentication when accessing the registry, even for GET requests.",
  },

  // Authentication
  {
    key: "_authToken",
    category: "Authentication",
    type: "secret",
    description: "Bearer auth token (prefer registry-scoped //host/:_authToken=...).",
    example: "${NPM_TOKEN}",
  },
  {
    key: "_password",
    category: "Authentication",
    type: "secret",
    description: "Base64-encoded password or PAT (prefer //host/:_password=...).",
  },
  {
    key: "username",
    category: "Authentication",
    type: "string",
    description: "Username for basic/session authentication (e.g. VssSessionToken for Azure Artifacts).",
    example: "VssSessionToken",
  },
  {
    key: "email",
    category: "Authentication",
    type: "string",
    description: "Email address associated with the registry account.",
    example: "dev@example.com",
  },
  {
    key: "_auth",
    category: "Authentication",
    type: "secret",
    description: "Base64-encoded username:password basic auth string.",
  },
  {
    key: "otp",
    category: "Authentication",
    type: "secret",
    description: "One-time password for two-factor authentication.",
  },
  {
    key: "auth-type",
    category: "Authentication",
    type: "enum",
    defaultValue: "web",
    enumValues: ["web", "legacy"],
    description: "Authentication strategy to use with adduser/login.",
  },
  {
    key: "cidr",
    category: "Authentication",
    type: "string",
    description: "IP CIDR whitelist when creating tokens.",
  },

  // Install & Resolution
  {
    key: "save-exact",
    category: "Install & Resolution",
    type: "boolean",
    defaultValue: "false",
    description: "Pin saved dependencies to an exact version rather than a semver range (~ or ^).",
  },
  {
    key: "save-prefix",
    category: "Install & Resolution",
    type: "string",
    defaultValue: "^",
    description: "Configure how versions of packages saved to package.json get prefixed.",
  },
  {
    key: "legacy-peer-deps",
    category: "Install & Resolution",
    type: "boolean",
    defaultValue: "false",
    description: "Ignore peerDependencies conflicts during install (npm v4-v6 behavior).",
  },
  {
    key: "strict-peer-deps",
    category: "Install & Resolution",
    type: "boolean",
    defaultValue: "false",
    description: "Fail the install if any peerDependencies cannot be resolved cleanly.",
  },
  {
    key: "engine-strict",
    category: "Install & Resolution",
    type: "boolean",
    defaultValue: "false",
    description: "Refuse to install any package incompatible with the current Node.js version.",
  },
  {
    key: "ignore-scripts",
    category: "Install & Resolution",
    type: "boolean",
    defaultValue: "false",
    description: "Do not run scripts defined in package.json (recommended for supply-chain security).",
  },
  {
    key: "package-lock",
    category: "Install & Resolution",
    type: "boolean",
    defaultValue: "true",
    description: "Whether to read or write package-lock.json.",
  },
  {
    key: "lockfile-version",
    category: "Install & Resolution",
    type: "enum",
    defaultValue: "3",
    enumValues: ["1", "2", "3"],
    description: "Package-lock.json format version to generate.",
  },
  {
    key: "prefer-offline",
    category: "Install & Resolution",
    type: "boolean",
    defaultValue: "false",
    description: "Skip staleness checks for cached data, fetching from network only if missing.",
  },
  {
    key: "prefer-online",
    category: "Install & Resolution",
    type: "boolean",
    defaultValue: "false",
    description: "Force staleness checks for cached data, always preferring fresh registry data.",
  },
  {
    key: "offline",
    category: "Install & Resolution",
    type: "boolean",
    defaultValue: "false",
    description: "Force offline mode: never make network requests.",
  },
  {
    key: "fund",
    category: "Install & Resolution",
    type: "boolean",
    defaultValue: "true",
    description: "Display funding messages at the end of npm install.",
  },
  {
    key: "audit",
    category: "Install & Resolution",
    type: "boolean",
    defaultValue: "true",
    description: "Submit audit reports alongside installs.",
  },
  {
    key: "audit-level",
    category: "Install & Resolution",
    type: "enum",
    defaultValue: "low",
    enumValues: ["info", "low", "moderate", "high", "critical", "none"],
    description: "Minimum vulnerability level that causes npm audit to exit with non-zero code.",
  },
  {
    key: "omit",
    category: "Install & Resolution",
    type: "enum",
    enumValues: ["dev", "optional", "peer"],
    description: "Dependency types to omit from the installation tree.",
  },
  {
    key: "install-strategy",
    category: "Install & Resolution",
    type: "enum",
    defaultValue: "hoisted",
    enumValues: ["hoisted", "nested", "shallow", "linked"],
    description: "Strategy used to lay out node_modules.",
  },
  {
    key: "workspaces",
    category: "Install & Resolution",
    type: "boolean",
    defaultValue: "true",
    description: "Enable workspace-aware resolution.",
  },
  {
    key: "min-release-age",
    category: "Install & Resolution",
    type: "number",
    description: "Minimum age in days before installing a newly published package version.",
  },

  // Network & Proxy
  {
    key: "proxy",
    category: "Network & Proxy",
    type: "string",
    description: "HTTP proxy URL for outgoing registry requests.",
    example: "http://proxy.company.local:8080",
  },
  {
    key: "https-proxy",
    category: "Network & Proxy",
    type: "string",
    description: "HTTPS proxy URL for outgoing registry requests.",
    example: "http://proxy.company.local:8080",
  },
  {
    key: "noproxy",
    category: "Network & Proxy",
    type: "string",
    description: "Comma-separated domain suffixes that bypass the proxy.",
    example: "localhost,127.0.0.1,.internal.local",
  },
  {
    key: "strict-ssl",
    category: "Network & Proxy",
    type: "boolean",
    defaultValue: "true",
    description: "Verify SSL certificates when making HTTPS requests.",
  },
  {
    key: "cafile",
    category: "Network & Proxy",
    type: "path",
    description: "Path to a PEM file containing custom Certificate Authority certificates.",
  },
  {
    key: "certfile",
    category: "Network & Proxy",
    type: "path",
    description: "Path to a client SSL certificate file.",
  },
  {
    key: "keyfile",
    category: "Network & Proxy",
    type: "path",
    description: "Path to a client SSL private key file.",
  },
  {
    key: "fetch-retries",
    category: "Network & Proxy",
    type: "number",
    defaultValue: "2",
    description: "Number of retry attempts when fetching tarballs/metadata fails.",
  },
  {
    key: "fetch-retry-mintimeout",
    category: "Network & Proxy",
    type: "number",
    defaultValue: "10000",
    description: "Minimum timeout (ms) before retrying a failed fetch.",
  },
  {
    key: "fetch-retry-maxtimeout",
    category: "Network & Proxy",
    type: "number",
    defaultValue: "60000",
    description: "Maximum timeout (ms) before retrying a failed fetch.",
  },
  {
    key: "fetch-timeout",
    category: "Network & Proxy",
    type: "number",
    defaultValue: "300000",
    description: "Maximum time (ms) to wait for an HTTP request to complete.",
  },
  {
    key: "maxsockets",
    category: "Network & Proxy",
    type: "number",
    defaultValue: "15",
    description: "Maximum number of concurrent connections per origin.",
  },
  {
    key: "network-timeout",
    category: "Network & Proxy",
    type: "number",
    defaultValue: "300000",
    description: "Timeout in milliseconds for network requests (Yarn/npm compat).",
  },

  // Publishing & Init
  {
    key: "access",
    category: "Publishing & Init",
    type: "enum",
    defaultValue: "restricted",
    enumValues: ["public", "restricted"],
    description: "Default publish access level for scoped packages.",
  },
  {
    key: "tag",
    category: "Publishing & Init",
    type: "string",
    defaultValue: "latest",
    description: "Dist-tag applied when publishing a package without --tag.",
  },
  {
    key: "provenance",
    category: "Publishing & Init",
    type: "boolean",
    defaultValue: "false",
    description: "Generate and publish cryptographic provenance statements in CI.",
  },
  {
    key: "git-tag-version",
    category: "Publishing & Init",
    type: "boolean",
    defaultValue: "true",
    description: "Tag the commit when running npm version.",
  },
  {
    key: "sign-git-tag",
    category: "Publishing & Init",
    type: "boolean",
    defaultValue: "false",
    description: "GPG-sign git tags created by npm version.",
  },
  {
    key: "init-author-name",
    category: "Publishing & Init",
    type: "string",
    description: "Default author name used by npm init.",
  },
  {
    key: "init-author-email",
    category: "Publishing & Init",
    type: "string",
    description: "Default author email used by npm init.",
  },
  {
    key: "init-license",
    category: "Publishing & Init",
    type: "string",
    defaultValue: "ISC",
    description: "Default license used by npm init.",
  },
  {
    key: "init-version",
    category: "Publishing & Init",
    type: "string",
    defaultValue: "1.0.0",
    description: "Default version used by npm init.",
  },

  // Paths & Cache
  {
    key: "cache",
    category: "Paths & Cache",
    type: "path",
    description: "Location of npm's cache directory.",
  },
  {
    key: "prefix",
    category: "Paths & Cache",
    type: "path",
    description: "Location to install global items.",
  },
  {
    key: "tmp",
    category: "Paths & Cache",
    type: "path",
    description: "Directory for temporary files.",
  },
  {
    key: "script-shell",
    category: "Paths & Cache",
    type: "path",
    description: "Shell executable used to run package.json scripts.",
  },
  {
    key: "node-options",
    category: "Paths & Cache",
    type: "string",
    description: "Options to pass through to Node.js via NODE_OPTIONS.",
  },

  // Logging & UI
  {
    key: "loglevel",
    category: "Logging & UI",
    type: "enum",
    defaultValue: "notice",
    enumValues: ["silent", "error", "warn", "notice", "http", "info", "verbose", "silly"],
    description: "Verbosity level of npm logs.",
  },
  {
    key: "progress",
    category: "Logging & UI",
    type: "boolean",
    defaultValue: "true",
    description: "Display a progress bar during long-running operations.",
  },
  {
    key: "color",
    category: "Logging & UI",
    type: "enum",
    defaultValue: "true",
    enumValues: ["true", "false", "always"],
    description: "Enable or disable ANSI colors in CLI output.",
  },
  {
    key: "unicode",
    category: "Logging & UI",
    type: "boolean",
    defaultValue: "true",
    description: "Use Unicode characters in tree output.",
  },
  {
    key: "foreground-scripts",
    category: "Logging & UI",
    type: "boolean",
    defaultValue: "false",
    description: "Run all build scripts in the foreground so stdout/stderr appear live.",
  },

  // pnpm / Yarn compatibility
  {
    key: "shamefully-hoist",
    category: "pnpm / Yarn",
    type: "boolean",
    defaultValue: "false",
    description: "[pnpm] Hoist all dependencies to root node_modules for legacy compatibility.",
  },
  {
    key: "auto-install-peers",
    category: "pnpm / Yarn",
    type: "boolean",
    defaultValue: "true",
    description: "[pnpm] Automatically install missing non-optional peer dependencies.",
  },
  {
    key: "node-linker",
    category: "pnpm / Yarn",
    type: "enum",
    defaultValue: "isolated",
    enumValues: ["isolated", "hoisted", "pnp"],
    description: "[pnpm] Controls how packages are linked inside node_modules.",
  },
  {
    key: "public-hoist-pattern[]",
    category: "pnpm / Yarn",
    type: "string",
    description: "[pnpm] Array pattern for hoisting packages to root node_modules.",
    example: "*eslint*",
  },
  {
    key: "link-workspace-packages",
    category: "pnpm / Yarn",
    type: "enum",
    defaultValue: "true",
    enumValues: ["true", "false", "deep"],
    description: "[pnpm] Link locally available workspace packages instead of fetching from registry.",
  },
  {
    key: "enable-pre-post-scripts",
    category: "pnpm / Yarn",
    type: "boolean",
    defaultValue: "true",
    description: "[pnpm] Run pre/post lifecycle scripts automatically.",
  },
];

export interface AuthPreset {
  id: string;
  name: string;
  hostPlaceholder: string;
  defaultUsername: string;
  defaultEmail: string;
  usesBase64Password: boolean;
  hint: string;
}

export const AUTH_PRESETS: AuthPreset[] = [
  {
    id: "azure-devops",
    name: "Azure DevOps Artifacts (_password Base64)",
    hostPlaceholder: "//pkgs.dev.azure.com/myorg/myproject/_packaging/myfeed/npm/registry/",
    defaultUsername: "VssSessionToken",
    defaultEmail: "not-used@example.com",
    usesBase64Password: true,
    hint: "Generates :username, Base64-encoded :_password, and :email entries.",
  },
  {
    id: "npmjs",
    name: "npmjs.org (_authToken)",
    hostPlaceholder: "//registry.npmjs.org/",
    defaultUsername: "",
    defaultEmail: "",
    usesBase64Password: false,
    hint: "Generates //registry.npmjs.org/:_authToken=<token>.",
  },
  {
    id: "github-packages",
    name: "GitHub Packages (_authToken)",
    hostPlaceholder: "//npm.pkg.github.com/",
    defaultUsername: "",
    defaultEmail: "",
    usesBase64Password: false,
    hint: "Generates //npm.pkg.github.com/:_authToken=<PAT>.",
  },
  {
    id: "verdaccio-custom",
    name: "Verdaccio / Private Registry (_authToken)",
    hostPlaceholder: "//packages.example.com:4873/",
    defaultUsername: "",
    defaultEmail: "",
    usesBase64Password: false,
    hint: "Generates //host/:_authToken=<token> for private registries.",
  },
  {
    id: "custom-basic",
    name: "Nexus / Artifactory (username + Base64 _password)",
    hostPlaceholder: "//artifactory.example.com/artifactory/api/npm/npm-repo/",
    defaultUsername: "svc-npm",
    defaultEmail: "npm@example.com",
    usesBase64Password: true,
    hint: "Generates :username, Base64 :_password, :email and always-auth=true.",
  },
];
