import manifest from '../../package.json' with { type: 'json' }

export const serverName: string = manifest.name
export const version: string = manifest.version
export const toolName = 'compare_completion_month'
