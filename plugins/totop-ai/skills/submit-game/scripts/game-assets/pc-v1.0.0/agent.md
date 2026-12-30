# ToTop PC SDK 1.0.0 · Windows x64

Use this SDK for Windows games sold as one-time purchases on ToTop. It verifies launch entitlement. WebGL, HTML5, Godot Web, cloud saves and in-game items have separate workflows. Confirm the export target with the creator if an engine supports both platforms.

## Get the kit

1. Read the [developer guide](https://totop.ai/developers/pc/). Get the [Windows x64 kit](https://totop.ai/sdk/pc/v1.0.0/ToTopPC-Windows-x64.zip) and [SHA256SUMS](https://totop.ai/sdk/pc/v1.0.0/SHA256SUMS). Verify the ZIP digest before extracting and the inner manifest before copying files. This developer preview has no Windows publisher signature. Inspect files before running or importing them. Do not overwrite existing integration work.
2. In [Creator Center → Content → Works](https://totop.ai/me/studio?tab=works), select the game and enter the intended Windows version. Operations must bind the native application first. The registered callback is exactly `http://127.0.0.1:53682/callback`. Use the public client ID with its `app:` prefix, game UUID and matching version. No client secret, user password or payment key belongs in a game.
3. Use the setup line from the upload form, e.g. `app:your-game/00000000-0000-0000-0000-000000000000/1.0.0`. Replace all sample values. Compile the values into this build. Never accept a player-supplied server endpoint or local paid flag. A setup line does not grant access.

## Integrate once before gameplay

- Unity Windows x64. Copy `Unity/Assets/ToTopPC` under Assets. Add ToTopPCGate to an empty first scene. Paste Setup, set Next Scene, include both in the build. Alternatively await ToTopPC.InitAsync(clientId, gameId, version) and enter gameplay only on ToTopPC.Result.Allowed.
- Godot 4.3+ standard precision. Copy `Godot/addons/totop_pc` under res://addons. Attach startup.gd to the empty main scene, paste Setup and choose Next Scene. Export both DLLs and the GDExtension. Alternatively await ToTopPC.init_async(self, client_id, game_id, version) and require ToTopPC.Result.ALLOWED.
- Unreal Engine 5. Compile `Unreal/Plugins/ToTopPC` as a Win64 source plugin in the project. In a startup level call the ToTop PC Init Blueprint node. Open the game level only from Allowed. Handle Denied and package the plugin DLL.
- C/C++. Use Native/ToTopPC.h, ToTopPC.lib and ToTopPC.dll. Call ToTopPC_Init on a worker and require TOTOP_ALLOWED. In a frame loop use Begin, Poll and Cancel. A ticket or pending result never grants access.
- Go 1.22+. Import the bundled Go/pc-sdk via the replace directive shown in Go/example/go.mod. Call pc.Init(ctx, cfg) and only start gameplay on nil.

Run the same gate on every entry path including a direct EXE launch or a saved game. The SDK uses system browser sign-in and an online check at every launch. Keep gameplay closed on denial, missing DLL, network failure, unsupported version or cancellation. Do not log tokens, callbacks or order details.

## Test and hand off

Verify on a clean Windows x64 machine. Test a purchased restart, a different account without access, an offline start, an incorrect version, a full refund and a blocked build. Use separate sandbox identities without an active tester grant to verify purchases and refunds. The published kit targets production. Sandbox builds must use a separately compiled test SDK. Never simulate payment by modifying a local file.

Package all dependencies. Report what you verified, what still needs Windows testing and the build SHA-256. Read get_submission_requirements. When pcSdk.mcpUploadSupported is true, use get_pc_game to check the listing and client binding. Submit pricing and verified media via submit_pc_listing. Use prepare_local_artifact with purpose pc, start_pc_build, get_pc_upload_parts, upload_local_artifact and complete_pc_build for EXE, MSI or ZIP files. Check get_pc_game for build and listing approval. Creator Center → Works also supports this workflow. Do not run Web SDK installers, start_upload or submit_game for Windows binaries. Never upload, sell or publish without the creator's explicit instruction. A successful launch record cannot prove that a game blocks denied launches.
