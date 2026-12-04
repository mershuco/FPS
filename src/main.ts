import { Game } from './game'
import { PointerMotion } from './pointer'
import { zones } from './world'
import { actions, BEST_TIME_KEY, bestTime, bindings, clock, defaults, keyLabel, MAX_SHIELD, readSettings, save, weapons, type Action, type Outcome, type Settings } from './state'

function byId<T extends HTMLElement = HTMLElement>(id: string) { return document.getElementById(id) as T }
const overlay = byId('overlay')
const hud = byId('hud')
const exitFeed = byId('exit-feed')
const menuNames = ['title', 'pause', 'settings', 'controls', 'result'] as const
type Menu = typeof menuNames[number]
let menu: Menu = 'title'
let previous: 'title' | 'pause' = 'title'
let settings = readSettings()
let game: Game
let started = false
let pendingLock = false
let requestId = 0
let click = false
let fire = false
let aim = false
let crouch = false
let remap: Action | null = null
let ended = false
let lastHud = 0
const pressed = new Set<string>()
const pointer = new PointerMotion()
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

function showScreen(screen: Menu | 'combat' | 'escape') {
  const wasTitle = document.body.dataset.screen === 'title'
  document.body.dataset.screen = screen
  if (wasTitle !== (screen === 'title')) game?.resize()
}

function open(menuName: Menu, focus = true) {
  menu = menuName
  overlay.hidden = false; hud.hidden = true; exitFeed.hidden = true
  for (const section of menuNames) byId(section + '-screen').hidden = section !== menu
  byId('scene-label').hidden = menuName !== 'title'
  showScreen(menuName)
  remap = null
  if (menuName === 'title') {
    const record = bestTime()
    byId('best').textContent = record === null ? '' : '최고 기록 ' + clock(record)
    byId('lock-error').hidden = true
  }
  if (menuName === 'settings') {
    byId('fullscreen-status').hidden = true
    renderSettings()
  }
  if (menuName === 'controls') renderControls()
  if (focus) {
    const heading = menuName === 'title' ? '[data-action="begin"]' : 'h2'
    byId(menuName + '-screen').querySelector<HTMLElement>(heading)?.focus({ preventScroll: true })
  }
}
function clearInput() {
  pressed.clear(); pointer.clear(); fire = aim = click = crouch = false
}
function pause(message = '계속하기를 눌러 마우스를 다시 고정하세요.') {
  if (!game || (!game.run.active && !pendingLock)) return
  pendingLock = false; requestId++
  game.run.active = false; clearInput(); game.sound.running(false)
  if (document.pointerLockElement) document.exitPointerLock()
  byId('pause-msg').textContent = message
  open('pause')
}
function lockFailure(id = requestId) {
  if (!pendingLock || id !== requestId) return
  pendingLock = false
  const tip = '마우스 고정에 실패했습니다. PC 브라우저의 이 탭을 선택한 뒤 버튼을 다시 누르세요.'
  if (menu === 'title') {
    byId('lock-error').textContent = tip; byId('lock-error').hidden = false
  } else { byId('pause-msg').textContent = tip; open('pause') }
}
function requestLock(fresh: boolean) {
  if (pendingLock || !game) return
  if (fresh) {
    game.reset(); clearInput(); ended = false
  }
  byId('lock-error').hidden = true
  pendingLock = true
  const id = ++requestId
  void game.sound.unlock()
  const canvas = game.renderer.domElement
  void (async () => {
    try {
      await canvas.requestPointerLock({ unadjustedMovement: true })
    } catch (error) {
      if (!pendingLock || id !== requestId) return
      if (error instanceof DOMException && error.name === 'NotSupportedError') {
        try { await canvas.requestPointerLock(); return } catch { /* Fall through to the retry prompt. */ }
      }
      lockFailure(id)
    }
  })()
  window.setTimeout(() => lockFailure(id), 1250)
}
document.addEventListener('pointerlockchange', () => {
  if (!game) return
  if (document.pointerLockElement === game.renderer.domElement) {
    if (!pendingLock || document.hidden) { document.exitPointerLock(); return }
    pendingLock = false; started = true
    game.run.active = true; game.sound.running(true); clearInput(); pointer.locked(performance.now())
    overlay.hidden = true; hud.hidden = false; showScreen('combat'); renderHud()
  } else if (game.run.active) pause()
})
document.addEventListener('visibilitychange', () => { if (document.hidden) pause('탭 전환으로 일시정지되었습니다.') })
window.addEventListener('blur', () => { if (game?.run.active) pause() })
window.addEventListener('resize', () => game?.resize())
document.addEventListener('fullscreenchange', () => game?.resize())
document.addEventListener('contextmenu', event => event.preventDefault())
document.addEventListener('mousemove', event => {
  if (!game?.run.active || document.pointerLockElement !== game.renderer.domElement) return
  if (pointer.accepts(event.movementX, event.movementY, performance.now())) game.look(event.movementX, event.movementY)
})
document.addEventListener('mousedown', event => {
  if (!game?.run.active) return
  if (event.button === 0) { fire = true; click = true }
  if (event.button === 2) aim = settings.toggleAim ? !aim : true
})
document.addEventListener('mouseup', event => {
  if (event.button === 0) fire = false
  if (event.button === 2 && !settings.toggleAim) aim = false
})
document.addEventListener('wheel', event => {
  if (!game?.run.active || !event.deltaY) return
  event.preventDefault(); game.equip(game.equipped === 0 ? 1 : 0)
}, { passive: false })
const down = (action: Action) => pressed.has(settings.keys[action])
document.addEventListener('keydown', event => {
  if (!exitFeed.hidden && event.code === 'Escape') {
    event.preventDefault(); finishEscapeFeed(); return
  }
  if (remap) {
    event.preventDefault()
    const action = remap, key = event.code, status = byId('bind-status')
    if (key === 'Escape') { renderControls('키 변경을 취소했습니다.', action); return }
    if (!/^(Key[A-Z]|Digit\d|Arrow\w+|Space|Tab|ShiftLeft|ControlLeft|AltLeft)$/.test(key) || event.metaKey || (event.ctrlKey && key !== 'ControlLeft') || (event.altKey && key !== 'AltLeft')) {
      status.textContent = '영문자, 숫자, 방향키 또는 화면에 표시된 기본 키를 사용하세요.'; return
    }
    const conflict = actions.find(other => other !== action && settings.keys[other] === key)
    if (conflict) { status.textContent = bindings[conflict][0] + ' 키와 겹칩니다.'; return }
    settings.keys[action] = key; persist(); renderControls('키를 변경했습니다.', action); return
  }
  if (!game?.run.active) {
    if (event.code === 'Escape' && (menu === 'settings' || menu === 'controls')) {
      open(menu === 'controls' && controlsFromSettings ? 'settings' : previous)
    }
    return
  }
  if (event.code === 'Escape') { event.preventDefault(); pause(); return }
  if (!actions.some(a => settings.keys[a] === event.code)) return
  event.preventDefault(); pressed.add(event.code)
  if (event.repeat) return
  const key = event.code
  if (key === settings.keys.crouch && settings.toggleCrouch) crouch = !crouch
  if (key === settings.keys.jump) game.jump(settings.toggleCrouch ? crouch : down('crouch'))
  if (key === settings.keys.reload) game.startReload()
  if (key === settings.keys.rifle) game.equip(0)
  if (key === settings.keys.pistol) game.equip(1)
  if (key === settings.keys.swap) game.equip(game.equipped === 0 ? 1 : 0)
  if (key === settings.keys.interact) game.interact()
  if (key === settings.keys.light) game.toggleLight()
})
document.addEventListener('keyup', event => pressed.delete(event.code))

const settingGroups = [
  ['화면과 소리', [
    ['quality', '그래픽 품질', ['낮음', '표준', '높음']],
    ['resolution', '내부 해상도', .45, 1, .01, '%'],
    ['volume', '음량', 0, 1, .05, '%'],
    ['fov', '시야각', 58, 100, 1, '°'],
    ['bob', '이동 시 카메라 흔들림', 0, 1, .05, '%'],
    ['shake', '피격 및 발사 흔들림', 0, 1, .05, '%'],
    ['flash', '섬광 강도', 0, 1, .05, '%'],
  ]],
  ['마우스', [
    ['sens', '마우스 감도', .25, 2.5, .05, '×'],
    ['adsSens', '조준 감도 배율', .2, 1.25, .05, '×'],
    ['invert', '수직 반전'],
  ]],
  ['전투 조작', [
    ['toggleAim', '조준 상태 유지'],
    ['toggleCrouch', '앉은 상태 유지'],
    ['autoReload', '자동 재장전'],
  ]],
] as const
function persist() {
  save('cooling-settings', settings)
  for (const action of ['forward', 'left', 'back', 'right', 'interact'] as const) {
    text('guide-' + action, keyLabel(settings.keys[action]))
  }
  text('hud-reload', keyLabel(settings.keys.reload))
  text('hud-swap', keyLabel(settings.keys.swap))
  if (game) {
    game.settings = settings
    game.sound.setVolume(settings.volume)
    if (!game.run.active) game.sound.running(false)
    game.resize()
  }
}
function renderSettings() {
  const list = byId('settings-list'); list.replaceChildren()
  for (const [heading, rows] of settingGroups) {
    const group = document.createElement('section'), title = document.createElement('h3')
    group.className = 'settings-group'; title.textContent = heading; group.append(title)
    for (const [key, caption, type, max, step, unit] of rows) {
      const row = document.createElement('div'), label = document.createElement('label')
      const id = 'setting-' + key
      row.className = 'setting-row'; label.htmlFor = id; label.textContent = caption; row.append(label)
      if (Array.isArray(type)) {
        const select = document.createElement('select')
        select.id = id
        type.forEach((option, index) => select.add(new Option(option, String(index))))
        select.value = String(settings[key])
        select.addEventListener('change', () => { settings.quality = Number(select.value); persist() })
        row.append(select)
      } else {
        const input = document.createElement('input'); input.id = id
        if (typeof type === 'number') {
          const value = document.createElement('div'), output = document.createElement('output')
          value.className = 'setting-value'; output.htmlFor.add(id); output.setAttribute('aria-hidden', 'true')
          input.type = 'range'; input.min = String(type); input.max = String(max); input.step = String(step)
          input.value = String(settings[key])
          const showValue = () => {
            const formatted = (unit === '%' ? Math.round(input.valueAsNumber * 100) : input.valueAsNumber) + unit
            output.value = formatted; input.setAttribute('aria-valuetext', formatted)
          }
          input.addEventListener('input', () => {
            Object.assign(settings, { [key]: input.valueAsNumber }); showValue(); persist()
          })
          showValue(); value.append(input, output); row.append(value)
        } else {
          input.type = 'checkbox'; input.checked = Boolean(settings[key])
          input.addEventListener('change', () => { Object.assign(settings, { [key]: input.checked }); persist() })
          row.append(input)
        }
      }
      group.append(row)
    }
    list.append(group)
  }
}
let controlsFromSettings = false
function renderControls(message = '키를 선택해 변경할 수 있습니다.', focusAction?: Action) {
  remap = null
  const list = byId('controls-list'); list.replaceChildren()
  const fixed = [['시점 이동, 발사, 조준', '마우스'], ['무기 교체', '스크롤'], ['일시정지', 'Esc']]
  for (const [caption, value] of fixed) {
    const row = document.createElement('div'), name = document.createElement('span'), key = document.createElement('kbd')
    row.className = 'binding-row'; name.textContent = caption; key.textContent = value; row.append(name, key); list.append(row)
  }
  for (const action of actions) {
    const row = document.createElement('div'), name = document.createElement('span'), button = document.createElement('button')
    row.className = 'binding-row'; name.textContent = bindings[action][0]; button.textContent = keyLabel(settings.keys[action])
    button.setAttribute('aria-label', name.textContent + ' 키: ' + button.textContent)
    button.setAttribute('aria-pressed', 'false')
    button.addEventListener('click', () => {
      list.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false')
      remap = action
      button.setAttribute('aria-pressed', 'true')
      byId('bind-status').textContent = bindings[action][0] + '에 사용할 키를 누르세요. Esc로 취소할 수 있습니다.'
    })
    row.append(name, button); list.append(row)
    if (action === focusAction) button.focus()
  }
  byId('bind-status').textContent = message
}
overlay.addEventListener('click', event => {
  const button = (event.target as Element).closest<HTMLButtonElement>('[data-action]')
  if (!button) return
  switch (button.dataset.action) {
    case 'begin': requestLock(true); break
    case 'resume': requestLock(false); break
    case 'settings': previous = menu === 'pause' ? 'pause' : 'title'; open('settings'); break
    case 'controls':
      controlsFromSettings = menu === 'settings'
      if (!controlsFromSettings) previous = menu === 'pause' ? 'pause' : 'title'
      open('controls'); break
    case 'back': open(menu === 'controls' && controlsFromSettings ? 'settings' : previous); break
    case 'home':
      if (game) { game.run.active = false; game.sound.running(false); game.reset() }
      started = false; ended = false; pendingLock = false; requestId++; open('title'); break
    case 'defaults': settings = defaults(); persist(); renderSettings(); break
    case 'fullscreen': {
      const toggle = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
      byId('fullscreen-status').hidden = true
      void toggle.catch(() => {
        byId('fullscreen-status').hidden = false
        text('fullscreen-status', '이 브라우저에서 전체화면을 열 수 없습니다.')
      })
      break
    }
  }
})
const text = (id: string, value: string | number) => {
  const element = byId(id), newValue = String(value)
  if (element.textContent !== newValue) element.textContent = newValue
}
const bar = (id: string, value: number) => { byId(id).style.transform = `scaleX(${Math.max(0, value)})` }
function renderHud() {
  const { run, equipped } = game
  const remaining = 300 - run.stats.time
  text('timer', clock(remaining))
  byId('timer').className = remaining <= 20 ? 'danger' : remaining <= 60 ? 'warn' : ''
  text('zone', zones[game.zone].label)
  text('objective', game.objective)
  text('hp', Math.ceil(run.hp)); bar('hp-bar', run.hp / 100)
  text('shield', Math.ceil(run.shield)); bar('shield-bar', run.shield / MAX_SHIELD)
  text('weapon-name', weapons[equipped].name)
  text('ammo', run.ammo[equipped].mag); text('reserve', ' / ∞')
  text('weapon-state', game.reloadTime > 0 ? '재장전 중' : game.equipTime > 0 ? '무기 교체 중' : '')
  byId('boss').hidden = game.zone !== 4 || game.boss.hp <= 0
  text('boss-label', game.bossPhase === 2 ? 'AI 지휘 기체 · 2페이즈' : 'AI 지휘 기체')
  byId('boss').classList.toggle('phase-two', game.bossPhase === 2)
  bar('boss-bar', game.boss.hp / game.boss.spec.hp)
  const prompt = byId('prompt')
  prompt.hidden = !game.prompt
  if (game.prompt) { text('interact-key', keyLabel(settings.keys.interact)); prompt.querySelector('b')!.textContent = game.prompt.label }
  byId('quick').hidden = !down('quick')
  if (down('quick')) text('quick',
    `${game.objective}\n${keyLabel(settings.keys.interact)} 상호작용 · ${keyLabel(settings.keys.reload)} 재장전\n${keyLabel(settings.keys.swap)} 무기 교체 · ${keyLabel(settings.keys.light)} 손전등`)
}
function startEscapeFeed() {
  clearInput()
  if (document.pointerLockElement) document.exitPointerLock()
  overlay.hidden = true; hud.hidden = true; exitFeed.hidden = false; showScreen('escape')
  game.escape.start(game.position)
  text('feed-time', '00:00:00')
  text('feed-camera', 'CAM 06'); text('feed-location', '비상 탈출구')
  byId('skip-feed').focus({ preventScroll: true })
}
function finishEscapeFeed() {
  if (exitFeed.hidden || ended) return
  game.escape.finish()
  showOutcome('escaped')
}
byId('skip-feed').addEventListener('click', finishEscapeFeed)

function showOutcome(outcome: Outcome) {
  ended = true
  game.sound.running(false); clearInput()
  if (document.pointerLockElement) document.exitPointerLock()
  const { stats } = game.run
  const escaped = outcome === 'escaped'
  const record = bestTime()
  const best = escaped && (record === null || stats.time < record)
  if (best) save(BEST_TIME_KEY, stats.time)
  text('result-label', best ? '최고 기록 경신' : '')
  byId('result-label').hidden = !best
  text('result-title', escaped ? '탈출 성공' : '임무 실패')
  const pairs: [string, string | number][] = escaped
    ? [['완료 시간', clock(stats.time)], ['처치 수', stats.kills], ['명중률', stats.shots ? Math.round(stats.hits / stats.shots * 100) + '%' : '0%'], ['약점 명중', stats.weak], ['받은 체력 피해', Math.round(stats.damage)]]
    : [['실패 사유', outcome === 'dead' ? '체력 소진' : '시간 초과'], ['진행 시간', clock(stats.time)], ['처치 수', stats.kills]]
  const list = byId('result-stats'); list.replaceChildren()
  for (const [label, value] of pairs) {
    const row = document.createElement('div'), name = document.createElement('dt'), number = document.createElement('dd')
    name.textContent = label; number.textContent = String(value); row.append(name, number); list.append(row)
  }
  open('result')
}
let last = performance.now(), accumulator = 0
function frame(now: number) {
  requestAnimationFrame(frame)
  const elapsed = Math.min(.22, Math.max(0, (now - last) / 1000))
  last = now
  if (game.run.active) {
    accumulator += elapsed
    const step = 1 / 90
    while (accumulator >= step && game.run.active) {
      game.step(step, {
        x: Number(down('right')) - Number(down('left')), z: Number(down('back')) - Number(down('forward')),
        sprint: down('sprint'), crouch: settings.toggleCrouch ? crouch : down('crouch'), aim, fire, click,
      })
      accumulator -= step; click = false
    }
    if (now - lastHud > 52) { lastHud = now; renderHud() }
  } else accumulator = 0
  if (game.run.outcome && !ended) {
    if (game.run.outcome !== 'escaped') showOutcome(game.run.outcome)
    else if (!game.escape.visible) startEscapeFeed()
    else if (game.escape.advance(elapsed)) finishEscapeFeed()
    else {
      if (game.escape.outside) { text('feed-camera', 'CAM 07'); text('feed-location', '기지 외곽') }
      const frames = game.escape.frames
      text('feed-time', `00:${String(Math.floor(frames / 30)).padStart(2, '0')}:${String(frames % 30).padStart(2, '0')}`)
    }
  }
  byId('crosshair').className = [game.aimMix > .5 ? 'ads' : '', game.hitTime > 0 ? 'hit' : '', game.hitWeak ? 'weak' : ''].join(' ')
  byId('missile-danger').hidden = !game.run.active || !game.warnings.missileThreatAt(game.position)
  byId('wave-warning').hidden = !game.run.active || !game.waveVolley
  const hitDirection = byId('hit-direction')
  const directionOpacity = Math.max(0, Math.min(1, (.8 - (game.run.stats.time - game.damagedAt)) / .42))
  hitDirection.hidden = !game.run.active || directionOpacity === 0
  if (!hitDirection.hidden) {
    hitDirection.style.opacity = String(directionOpacity)
    hitDirection.style.setProperty('--bearing', `${game.damageBearing + game.yaw}rad`)
  }
  const damage = byId('damage')
  const healthHaze = byId('health-haze')
  const impact = game.run.active ? game.flash * settings.flash : 0
  damage.style.opacity = String(impact)
  healthHaze.style.opacity = game.run.active ? String(Math.max(0, 1 - game.run.hp / 45)) : '0'
  if (impact > 0) {
    damage.style.setProperty('--impact-center', `${50 - game.damageSide * 18}%`)
    damage.classList.toggle('health-hit', game.healthHit)
  }
  game.render(!started, reducedMotion.matches ? 0 : now / 1000)
}
try {
  game = new Game(byId('view'), settings)
  persist(); open('title', false)
  byId('title-screen').querySelector<HTMLButtonElement>('[data-action="begin"]')!.disabled = false
  requestAnimationFrame(frame)
} catch (error) {
  console.error(error)
  open('title', false); byId('lock-error').hidden = false
  text('lock-error', 'WebGL 2를 초기화할 수 없습니다. 하드웨어 가속을 지원하는 PC 브라우저에서 다시 열어 주세요.')
}
byId('title-screen').querySelectorAll<HTMLButtonElement>('button:not(.primary)').forEach(button => {
  button.disabled = false
})
