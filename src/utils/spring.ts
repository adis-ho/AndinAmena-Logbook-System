export interface SpringConfig {
    /** Damping ratio: 1.0 = critically damped (no overshoot), ~0.8 = slight momentum bounce */
    dampingRatio: number;
    /** Response time in seconds (e.g. 0.25 for snappy tabs, 0.3 for sheets) */
    response: number;
}

export interface SpringState {
    value: number;
    velocity: number;
}

/**
 * Advance a 1D spring by dt seconds toward target using semi-implicit integration
 * parameterized by Apple's (dampingRatio, response) pair.
 */
export function stepSpring(
    state: SpringState,
    target: number,
    dt: number,
    config: SpringConfig
): SpringState {
    const clampedDt = Math.min(Math.max(dt, 0), 1 / 30);
    const stiffness = Math.pow((2 * Math.PI) / config.response, 2);
    const damping = (4 * Math.PI * config.dampingRatio) / config.response;

    const displacement = state.value - target;
    const force = -stiffness * displacement - damping * state.velocity;
    const nextVelocity = state.velocity + force * clampedDt;
    const nextValue = state.value + nextVelocity * clampedDt;

    if (Math.abs(nextValue - target) < 0.05 && Math.abs(nextVelocity) < 0.05) {
        return { value: target, velocity: 0 };
    }
    return { value: nextValue, velocity: nextVelocity };
}

/** Apple exponential deceleration projection (decelerationRate = 0.998 for scroll/sheet feel) */
export function projectMomentum(initialVelocityPxPerSec: number, decelerationRate = 0.998): number {
    return ((initialVelocityPxPerSec / 1000) * decelerationRate) / (1 - decelerationRate);
}

/** Apple progressive boundary resistance */
export function rubberband(overshoot: number, dimension: number, constant = 0.55): number {
    if (dimension <= 0) return 0;
    return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}
