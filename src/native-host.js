import { execFile } from 'node:child_process'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { NativeJobError, stageNativeJob, resumeNativeJob } from './native-audit.js'

const launch = promisify(execFile)
const helper = fileURLToPath(new URL('../native/PrismLensLab.exe', import.meta.url))

const reasons = new Map([
  [11, '需要 64 位 Windows 桌面会话，不能在无桌面的服务中控制 Prism。'],
  [12, '当前原生适配器需要系统非 Unicode 程序代码页 936。可继续离线预览和导出。'],
  [13, '未识别本机 Prism.Command 注册信息。请确认已安装并激活 Windows 版 GraphPad Prism。'],
  [14, '仅适配 GraphPad Prism 10.6.0（890）英文界面。其他版本可用离线分析与脚本包。'],
  [15, '无法核验 Prism.Automation 安装信息，请核对系统环境。'],
  [21, '标题或路径含本机 Prism 脚本不支持的字符。请换用可在简体中文 Windows 中显示的文字。'],
  [
    22,
    '专用 Prism 进程或脚本启动失败。请检查本机许可、欢迎页、未完成的弹窗及系统资源，确认任务已停止后再试。',
  ],
  [23, '未能单独识别每一组图例。请缩短图例文字、减少标注，或先使用默认图例字体。'],
  [24, '本机 Prism 调色板状态不符。请核对语言和版本，或先用整套配色。'],
  [25, '未通过原生统计核验。请核对有效样本量、重复配对、方差与缺失情况。'],
  [26, '图上标注未通过核验。请核对图型、比较方向及显示组对。'],
  [27, '未找到预期的 Prism 控件。请确认英文界面、没有未完成弹窗，任务执行时不要操作专用窗口。'],
  [28, '工程保存或重新打开后的检查未通过，本版不会作为后续改图依据。'],
  ['ENOENT', '未找到随插件安装的 PrismLensLab.exe，请检查安装包。'],
  ['EACCES', '本机策略阻止了原生适配器。请核实安装包来源和权限，勿关闭系统防护。'],
  ['EPERM', '系统未允许执行本机原生适配器。请核实安装包来源和权限。'],
])
export async function checkNative() {
  if (process.platform !== 'win32') return { ok: false, message: '原生执行需要本机 Windows 版 DSH。' }
  try {
    await launch(helper, ['--check'], { windowsHide: true, shell: false, timeout: 15000, maxBuffer: 4096 })
    return {
      ok: true,
      message: '已识别 Prism 10.6.0（890）、COM 注册和代码页 936。请另行确认已激活且使用英文界面。',
    }
  } catch (e) {
    return {
      ok: false,
      message: reasons.get(e.code) ?? '无法启动只读环境检查，请确认本机支持 .NET Framework 4.8。',
    }
  }
}

// The only executable is the bundled helper. No command line, shell, client
// path or remote logging. C# checks the reopened analysis before exiting zero.
export async function runNativeTest(request) {
  if (request?.confirmed !== true) throw Error('请核对数据与分析方案，在本机确认后再运行。')
  if (process.platform !== 'win32') throw Error('须在已安装 Prism 的 Windows 本机 DSH 中运行。')
  const job = await stageNativeJob(homedir(), request)
  const run = async (folder) => {
    try {
      await launch(helper, [], {
        cwd: folder,
        windowsHide: true,
        timeout: request?.plan?.method === 'twoWay' ? 600000 : 420000,
        maxBuffer: 16384,
        shell: false,
      })
    } catch (e) {
      if (e.killed) throw new NativeJobError('等待原生任务超时，请检查 Prism 窗口并确认任务已停止。')
      if (reasons.has(e.code)) throw new NativeJobError(reasons.get(e.code))
      throw new NativeJobError('原生任务已停止，请在本机检查 error.txt 和 progress.txt。')
    }
  }
  try {
    await run(job.folder)
    return await job.finish(run)
  } catch (e) {
    const reason = e instanceof NativeJobError ? e.message : '无法核验本次原生输出，请检查本机任务文件。'
    throw Error(reason + ' 任务目录 ' + job.folder)
  } finally {
    await job.release()
  }
}
export async function resumeNative(request) {
  if (process.platform !== 'win32') throw Error('请在之前运行 Prism 的 Windows 主机中恢复。')
  return resumeNativeJob(homedir(), request)
}
