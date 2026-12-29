# First setup

You need a running installation, see [Installation](installation.md).

## 1. Create the operator account

1. Open the address of your installation. You can choose the language at the top.
2. Enter the setup code. It works exactly once.

| Installation | Where the setup code is |
| --- | --- |
| Docker Compose | `SETUP_TOKEN` in `.env` |
| Coolify | `SERVICE_PASSWORD_64_SETUP` in the environment variables of the service |

This first account is the **operator**. It can invite other people. It cannot see their wardrobes.

## 2. Back up the two keys

Copy both values into your password manager **now**. Without them, all photos, all stored API keys and all ChatGPT sign-ins are lost, even if you have a backup of the data.

| Key for | Docker Compose | Coolify |
| --- | --- | --- |
| API keys | `ENCRYPTION_KEY` | `SERVICE_REALBASE64_32_AIKEY` |
| Photos | `MEDIA_ENCRYPTION_KEY` | `SERVICE_REALBASE64_32_MEDIAKEY` |

More about them: [Encryption keys](../configuration/encryption.md).

## 3. Answer the short setup

The app asks each new person for these things. Everything can be changed later in the settings.

1. **Language:** English or German.
2. **Theme:** one of six, in light, in dark or like the device.
3. **AI provider:** optional, with an API key, a sign-in at OpenRouter or your ChatGPT plan, see [AI providers](../configuration/ai-providers.md).
4. **Style:** ten steps about style, colours, fit and daily life. All of them are optional, **Later** remembers the position.

## 4. Add your first pieces

One photo and a category are enough. With a top, trousers and shoes, **Today** shows the first look. See [Wardrobe](../features/wardrobe.md).

## 5. Invite people

Settings → Invitations → **Create link**. See [Users](../administration/users.md).

## 6. Set up a backup

See [Backups](../administration/backups.md). Test the restore once before you rely on it.
