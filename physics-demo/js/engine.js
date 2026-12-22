/*
 * engine.js — 通用动画演示引擎
 * 职责：时间轴推进、状态机、速度倍率、快照、帧事件分发。
 * 设计原则：不依赖任何具体物理模型或渲染方式，二者通过接口注入。
 *
 * 注入的 model 需实现：
 *   reset(params)   重置到初始状态
 *   step(dt)        推进 dt 秒（引擎已乘速度倍率）
 *   getState()      返回当前状态快照（普通对象）
 *   isFinished()    是否结束
 */
(function (global) {
  'use strict';

  var STATE = { IDLE: 'idle', PLAYING: 'playing', PAUSED: 'paused', FINISHED: 'finished' };

  // 极简事件订阅
  function Emitter() { this._handlers = {}; }
  Emitter.prototype.on = function (evt, fn) {
    (this._handlers[evt] || (this._handlers[evt] = [])).push(fn);
    return this;
  };
  Emitter.prototype.emit = function (evt, payload) {
    var list = this._handlers[evt];
    if (!list) return;
    for (var i = 0; i < list.length; i++) list[i].call(this, payload);
  };

  function AnimationEngine(options) {
    options = options || {};
    if (!options.model) throw new Error('AnimationEngine 需要一个 model');

    this.model = options.model;
    this.modelFactory = options.modelFactory || null; // 用于快照恢复时重建模型
    this.params = options.params || {};
    this.duration = options.duration || 10; // 秒，时间轴总长（逻辑时长）
    this.speed = 1;
    this.state = STATE.IDLE;
    this.time = 0;
    this._lastTs = null;
    this._raf = null;
    this.snapshots = [];
    this.events = new Emitter();
    this.model.reset(this.params);
  }

  AnimationEngine.prototype.on = function (evt, fn) {
    this.events.on(evt, fn);
    return this;
  };

  AnimationEngine.prototype._emitState = function (extra) {
    this.events.emit('state', { state: this.state, time: this.time, speed: this.speed, extra: extra || null });
  };

  AnimationEngine.prototype._emitFrame = function () {
    this.events.emit('frame', {
      time: this.time,
      speed: this.speed,
      state: this.model.getState()
    });
  };

  AnimationEngine.prototype.loadParams = function (params) {
    this.params = Object.assign({}, this.params, params || {});
    this.pause();
    this.time = 0;
    this.state = STATE.IDLE;
    this.model.reset(this.params);
    this._emitFrame();
    this._emitState({ reason: 'params' });
  };

  AnimationEngine.prototype.play = function () {
    if (this.state === STATE.PLAYING) return;
    if (this.state === STATE.FINISHED) this.reset();
    this.state = STATE.PLAYING;
    this._lastTs = null;
    this._emitState({ reason: 'play' });
    var self = this;
    var loop = function (ts) {
      if (self.state !== STATE.PLAYING) return;
      if (self._lastTs === null) self._lastTs = ts;
      // 限制单帧步长，避免切到后台后被一次性快进
      var rawDt = Math.min((ts - self._lastTs) / 1000, 0.05);
      self._lastTs = ts;
      var dt = rawDt * self.speed;
      self.time += dt;
      self.model.step(dt);
      self._emitFrame();
      if (self.model.isFinished() || self.time >= self.duration) {
        self.time = Math.min(self.time, self.duration);
        self.state = STATE.FINISHED;
        self._emitFrame();
        self._emitState({ reason: 'finish' });
        self.events.emit('finish', { time: self.time });
        return;
      }
      self._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  };

  AnimationEngine.prototype.pause = function () {
    if (this.state !== STATE.PLAYING) return;
    this.state = STATE.PAUSED;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
    this._lastTs = null;
    this._emitState({ reason: 'pause' });
  };

  AnimationEngine.prototype.toggle = function () {
    if (this.state === STATE.PLAYING) this.pause();
    else this.play();
  };

  AnimationEngine.prototype.reset = function () {
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
    this._lastTs = null;
    this.time = 0;
    this.state = STATE.IDLE;
    this.model.reset(this.params);
    this._emitFrame();
    this._emitState({ reason: 'reset' });
  };

  AnimationEngine.prototype.setSpeed = function (s) {
    this.speed = Math.max(0.1, Number(s) || 1);
    this._emitState({ reason: 'speed' });
  };

  // 定位到指定逻辑时间：通过重置 + 固定小步确定性重放，保证物理状态一致
  AnimationEngine.prototype.seek = function (targetTime) {
    var wasPlaying = this.state === STATE.PLAYING;
    this.pause();
    targetTime = Math.max(0, Math.min(Number(targetTime) || 0, this.duration));
    this.time = 0;
    this.model.reset(this.params);
    var step = 1 / 120;
    var t = 0;
    while (t < targetTime - 1e-9) {
      var d = Math.min(step, targetTime - t);
      this.model.step(d);
      t += d;
    }
    this.time = targetTime;
    if (this.model.isFinished()) this.state = STATE.FINISHED;
    else this.state = wasPlaying ? STATE.PAUSED : this.state;
    this._emitFrame();
    this._emitState({ reason: 'seek' });
    if (wasPlaying) this.play();
  };

  AnimationEngine.prototype.saveSnapshot = function (name) {
    var snap = {
      name: name || ('快照 ' + (this.snapshots.length + 1)),
      time: this.time,
      params: Object.assign({}, this.params),
      state: this.model.getState(),
      createdAt: Date.now()
    };
    this.snapshots.push(snap);
    this.events.emit('snapshot', snap);
    return snap;
  };

  AnimationEngine.prototype.clearSnapshots = function () {
    this.snapshots = [];
  };

  global.PhysicsEngine = {
    STATE: STATE,
    Emitter: Emitter,
    AnimationEngine: AnimationEngine
  };
})(window);
