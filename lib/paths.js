import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * 定位 DSH home 与活动 profile。
 *
 * 早先这里读 `DSH_PROFILE_DIR` / `DSH_PROFILE`，缺省写死 `desktop`。这两个变量只在
 * 模型 shell 工具的执行环境里存在（`@deepseek-ai/dsh-shell-env` 每次执行重建），
 * 宿主进程本身拿不到；`desktop` 又只是 Windows 上那台机器的 profile 名。于是换一台
 * 机器（profile 叫 `web`）时 profileDir 指向不存在的目录，扫描全部落空，面板里每个
 * 插件都成了「未收录工具」。
 *
 * 现在以 launcher 注入的 `ctx.profileContext`（`{ name, dir, home }`，见
 * `docs/capability-seams.md`）为准，环境变量只作为显式覆盖保留。
 */

/**
 * 归一化可能为空的字符串。
 * @param {unknown} value
 */
function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * DSH home：profileContext.home → `DSH_HOME` → `~/.dsh`。
 * @param {{ profileContext?: any, env?: Record<string, string | undefined>, homeDir?: string }} [options]
 */
export function resolveDshHome(options = {}) {
  const { profileContext, env = process.env, homeDir = homedir() } = options
  const fromContext = text(profileContext?.home)
  if (fromContext !== '') return fromContext
  const fromEnv = text(env.DSH_HOME)
  if (fromEnv !== '') return fromEnv
  return join(homeDir, '.dsh')
}

/**
 * 活动 profile 目录，按可靠性排序：
 * 1. 显式 `DSH_PROFILE_DIR`（保留给手动覆盖 / 测试）；
 * 2. `ctx.profileContext.dir`（launcher 注入，任何平台都正确）；
 * 3. `pluginManager.profile.dir`（pluginManager 自己就是按 profileContext 构造的）；
 * 4. `<home>/profiles/<DSH_PROFILE>`（旧行为）；
 * 5. `<home>/profiles` 下唯一一个带 package.json 的目录；
 * 6. `<home>/profiles/desktop`（旧默认，兜底不让调用方拿不到路径）。
 * @param {{ profileContext?: any, pluginManager?: any, home: string, env?: Record<string, string | undefined> }} options
 */
export function resolveProfileDir(options) {
  const { profileContext, pluginManager, home, env = process.env } = options
  const explicit = text(env.DSH_PROFILE_DIR)
  if (explicit !== '') return explicit
  const fromContext = text(profileContext?.dir)
  if (fromContext !== '') return fromContext
  const fromManager = text(pluginManager?.profile?.dir)
  if (fromManager !== '') return fromManager
  const named = text(env.DSH_PROFILE)
  if (named !== '') return join(home, 'profiles', named)
  const discovered = discoverProfile(home)
  if (discovered !== null) return discovered
  return join(home, 'profiles', 'desktop')
}

/**
 * `<home>/profiles` 下唯一一个带 package.json 的 profile；不是恰好一个就返回 null。
 * @param {string} home
 */
export function discoverProfile(home) {
  const root = join(home, 'profiles')
  let entries
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch {
    return null
  }
  const candidates = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(root, entry.name))
    .filter((dir) => existsSync(join(dir, 'package.json')))
  return candidates.length === 1 ? candidates[0] : null
}

/**
 * profile 目录是否像一个装过插件的 profile（有 package.json）。
 * @param {string} profileDir
 */
export function isUsableProfileDir(profileDir) {
  return typeof profileDir === 'string' && profileDir !== '' && existsSync(join(profileDir, 'package.json'))
}
