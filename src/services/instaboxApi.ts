const INSTABOX_BASE_URL = 'https://api.instabox.sh'

export interface InstaboxMachine {
  id: string
  name: string
  state: string // running | paused | suspended | stopped | starting | stopping | ...
  hostname?: string
  sshHost?: string
  vcpus?: number
  memMiB?: number
  region?: string
  updatedAt?: string
}

export interface InstaboxOperation {
  id: string
  machineId?: string
  type?: string
  state: 'pending' | 'running' | 'succeeded' | 'failed' | string
  phase?: string
  error?: { code?: string; message?: string } | null
}

function makeIdempotencyKey(): string {
  return `lockin-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function buildHeaders(token: string, includeIdempotency = false): Record<string, string> {
  const clean = token.trim()
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  }
  if (clean.startsWith('ibk_')) {
    headers['X-API-Key'] = clean
  } else {
    headers.Authorization = `Bearer ${clean}`
  }
  if (includeIdempotency) {
    headers['Idempotency-Key'] = makeIdempotencyKey()
  }
  return headers
}

async function instaboxRequest<T>(
  token: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: Record<string, unknown>,
): Promise<T> {
  if (!token.trim()) {
    throw new Error('Add your InstaBox API key or OAuth token first.')
  }

  const res = await fetch(`${INSTABOX_BASE_URL}${path}`, {
    method,
    headers: buildHeaders(token, method === 'POST' || method === 'PATCH'),
    body: body ? JSON.stringify(body) : undefined,
  })

  const text = await res.text()
  let parsed: unknown = null
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = null
    }
  }

  if (!res.ok) {
    const errObj = (parsed as { error?: { message?: string; code?: string } } | null)?.error
    const msg =
      errObj?.message ||
      (res.status === 401
        ? 'Invalid or expired InstaBox key/token.'
        : res.status === 409
          ? 'Machine is busy or in cooldown.'
          : `InstaBox API error (${res.status})`)
    throw new Error(msg)
  }

  return parsed as T
}

function normalizeMachine(raw: Record<string, unknown>): InstaboxMachine {
  const spec = (raw.spec as Record<string, unknown> | undefined) ?? {}
  const ssh = (raw.ssh as Record<string, unknown> | undefined) ?? {}
  const hostname =
    (typeof raw.hostname === 'string' && raw.hostname) ||
    (typeof ssh.host === 'string' && ssh.host) ||
    (typeof raw.sshHost === 'string' && raw.sshHost) ||
    undefined

  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? raw.id ?? 'machine'),
    state: String(raw.state ?? raw.status ?? 'unknown').toLowerCase(),
    hostname,
    sshHost: hostname,
    vcpus: Number(raw.vcpus ?? spec.vcpus) || undefined,
    memMiB: Number(raw.memMiB ?? spec.memMiB) || undefined,
    region: typeof raw.region === 'string' ? raw.region : undefined,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
  }
}

export const instaboxApi = {
  async verifyToken(token: string): Promise<{ email?: string; name?: string }> {
    const data = await instaboxRequest<Record<string, unknown>>(token, 'GET', '/v1/me')
    const user = (data?.user as Record<string, unknown> | undefined) ?? data
    return {
      email: typeof user?.email === 'string' ? user.email : undefined,
      name: typeof user?.name === 'string' ? user.name : undefined,
    }
  },

  async listMachines(token: string): Promise<InstaboxMachine[]> {
    const data = await instaboxRequest<unknown>(token, 'GET', '/v1/machines')
    const arr = Array.isArray(data)
      ? data
      : Array.isArray((data as { machines?: unknown[] })?.machines)
        ? (data as { machines: unknown[] }).machines
        : Array.isArray((data as { items?: unknown[] })?.items)
          ? (data as { items: unknown[] }).items
          : []
    return arr
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map(normalizeMachine)
  },

  async getOperation(token: string, operationId: string): Promise<InstaboxOperation> {
    const data = await instaboxRequest<Record<string, unknown>>(
      token,
      'GET',
      `/v1/operations/${encodeURIComponent(operationId)}`,
    )
    const op = (data?.operation as Record<string, unknown> | undefined) ?? data
    return {
      id: String(op.id ?? operationId),
      machineId: typeof op.machineId === 'string' ? op.machineId : undefined,
      type: typeof op.type === 'string' ? op.type : undefined,
      state: String(op.state ?? 'running').toLowerCase(),
      phase: typeof op.phase === 'string' ? op.phase : undefined,
      error: (op.error as { code?: string; message?: string } | null) ?? null,
    }
  },

  async waitForOperation(
    token: string,
    operationId: string,
    onPhase?: (phase: string) => void,
    timeoutMs = 90000,
  ): Promise<void> {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const op = await instaboxApi.getOperation(token, operationId)
      if (op.phase && onPhase) onPhase(op.phase)
      if (op.state === 'succeeded' || op.state === 'completed') return
      if (op.state === 'failed' || op.state === 'cancelled') {
        throw new Error(op.error?.message || `Operation ${op.type ?? ''} failed.`)
      }
      await new Promise((r) => setTimeout(r, 1400))
    }
    throw new Error('Timed out waiting for InstaBox machine operation.')
  },

  async runLifecycleAction(
    token: string,
    machineId: string,
    action: 'resume' | 'wake' | 'start' | 'suspend' | 'stop',
    onPhase?: (phase: string) => void,
  ): Promise<void> {
    const data = await instaboxRequest<Record<string, unknown>>(
      token,
      'POST',
      `/v1/machines/${encodeURIComponent(machineId)}/${action}`,
      {},
    )
    const op = (data?.operation as Record<string, unknown> | undefined) ?? data
    const opId = typeof op?.id === 'string' ? op.id : null
    if (opId) {
      await instaboxApi.waitForOperation(token, opId, onPhase)
    }
  },

  /**
   * Smart wake/resume: tries resume first for paused/suspended machines,
   * falls back to start if the machine was stopped.
   */
  async wakeOrResumeMachine(
    token: string,
    machine: InstaboxMachine,
    onPhase?: (phase: string) => void,
  ): Promise<void> {
    const st = machine.state.toLowerCase()
    if (st === 'running') return
    if (st === 'stopped') {
      await instaboxApi.runLifecycleAction(token, machine.id, 'start', onPhase)
      return
    }
    try {
      await instaboxApi.runLifecycleAction(token, machine.id, 'resume', onPhase)
    } catch {
      await instaboxApi.runLifecycleAction(token, machine.id, 'start', onPhase)
    }
  },

  /**
   * Clean restart: if paused, resume first (InstaBox cannot stop a paused machine directly),
   * then stop, then start.
   */
  async restartMachine(
    token: string,
    machine: InstaboxMachine,
    onPhase?: (phase: string) => void,
  ): Promise<void> {
    const st = machine.state.toLowerCase()
    if (st === 'paused' || st === 'suspended') {
      onPhase?.('resuming')
      await instaboxApi.runLifecycleAction(token, machine.id, 'resume', onPhase)
    }
    if (st !== 'stopped') {
      onPhase?.('stopping')
      await instaboxApi.runLifecycleAction(token, machine.id, 'stop', onPhase)
    }
    onPhase?.('booting')
    await instaboxApi.runLifecycleAction(token, machine.id, 'start', onPhase)
  },
}
