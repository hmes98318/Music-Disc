import globals from "globals";
import pluginJs from "@eslint/js";
import tseslint from "typescript-eslint";


/** @type {import('eslint').Linter.Config[]} */
export default [
    {
        ignores: [
            ".github/",
            "dev/",
            "dist/",
            "node_modules/",
            "public/",
            "lavalink/",
            "views/",
            "dashboard/",
            "*.d.ts"
        ]
    },
    {
        files: ["**/*.{js,mjs,cjs,ts}"]
    },
    {
        languageOptions: { 
            globals: {
                ...globals.browser,
                ...globals.node,
                ...globals.es2021
            }
        }
    },
    pluginJs.configs.recommended,
    ...tseslint.configs.recommended,
    {
        rules: {
            "@typescript-eslint/no-unused-vars": [
                "error",
                {
                    argsIgnorePattern: "^_",
                    varsIgnorePattern: "^(_|error)$",
                    caughtErrorsIgnorePattern: "^(_|error)$"
                }
            ],
            "@typescript-eslint/ban-ts-comment": "off",
            "no-async-promise-executor": "off",
            "semi": "error",
            "no-console": "off",
            "no-empty": "off",
            "no-constant-condition": "off",
            "no-useless-escape": "off"
        }
    },
    {
        // The type rules of docs/coding-style.md
        files: ["**/*.ts"],
        rules: {
            "@typescript-eslint/no-explicit-any": "error",
            "@typescript-eslint/no-non-null-assertion": "error"
        }
    },
    {
        /**
         * Needs type information. Tests are left out, because their doubles
         * implement only the part of a type that the code under test reads.
         */
        files: ["src/**/*.ts"],
        languageOptions: {
            parserOptions: {
                projectService: true,
                tsconfigRootDir: import.meta.dirname
            }
        },
        rules: {
            "@typescript-eslint/no-unsafe-type-assertion": "error"
        }
    },
    {
        // Everything the bot prints goes through the logger
        files: ["src/**/*.ts"],
        rules: {
            "no-console": "error"
        }
    }
];
