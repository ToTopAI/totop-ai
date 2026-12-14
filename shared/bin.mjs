#!/usr/bin/env node
import { main } from './cli.mjs'
import { CoverError } from './cover.mjs'
main().catch(error=>{process.stderr.write(error instanceof CoverError ? error.hint+'\n' : 'ToTop operation failed or is unconfirmed. Check directory permissions, connection status and the same upload/submission before retrying. No credentials are printed.\n');process.exitCode=1})
