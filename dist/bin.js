#!/usr/bin/env node
// A tiny CLI over the kit, to try a product's sign-in at the account without that product's CLI:
//   forspring-cli-kit [auth] login  --product sitespring [--no-browser] [--json]
//   forspring-cli-kit whoami --product sitespring [--org <org>] [--json]
//   forspring-cli-kit token  --product sitespring [--org <org>]   (prints the access token: pipe it)
//   forspring-cli-kit logout --product sitespring [--org <org> | --all] [--json]
import { credentialFor, login, logout, whoami } from "./auth.js";
import { EXIT } from "./exit.js";
import { takeOrgFlag } from "./org.js";
import { emit, wantsJson } from "./output.js";
const { argv, org } = takeOrgFlag(process.argv);
const json = wantsJson(argv);
// `auth login` and `login` alike, so the fixes the kit prints (`<command> auth login`) work here.
const words = argv.slice(2).filter((a, i, all) => !a.startsWith("--") && all[i - 1] !== "--product");
const command = words[0] === "auth" ? words[1] : words[0];
const at = argv.indexOf("--product");
const product = at > 0 ? argv[at + 1] : process.env.FORSPRING_PRODUCT;
const usage = "usage: forspring-cli-kit <login|whoami|token|logout> --product <product> [--org <org>] [--all] [--no-browser] [--json]\n";
if (!product || !command) {
    process.stderr.write(usage);
    process.exitCode = EXIT.usage;
}
else {
    const base = { product, command: `forspring-cli-kit --product ${product}`, org };
    if (command === "login")
        process.exitCode = emit(await login({ ...base, open: !argv.includes("--no-browser") }), { json });
    else if (command === "whoami")
        process.exitCode = emit(await whoami(base), { json });
    else if (command === "logout")
        process.exitCode = emit(await logout({ ...base, all: argv.includes("--all") }), { json });
    else if (command === "token") {
        const c = await credentialFor(base);
        if (c.ok && !process.stdout.isTTY)
            process.stdout.write(c.token);
        else if (c.ok) {
            process.stderr.write("Refusing to print a token to a terminal; pipe it where it goes.\n");
            process.exitCode = EXIT.invalid;
        }
        else
            process.exitCode = emit(c, { json });
    }
    else {
        process.stderr.write(usage);
        process.exitCode = EXIT.usage;
    }
}
