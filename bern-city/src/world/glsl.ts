// Cross-fade between two detail levels of an instance, shared by the city and the vegetation material.
/** Seconds of the cross-fade between two detail levels. */
export const FADE = 0.3;
/** Vertex shader: aInst = (seed, -, start of the fade, +1 coming / -1 leaving / 0 steady). */
export const FADE_GLSL = /* glsl */`{ float k = clamp( ( uLife.w - aInst.z ) / ${FADE.toFixed(2)}, 0.0, 1.0 ); vFade = aInst.w == 0.0 ? 0.0 : aInst.w > 0.0 ? ( k >= 1.0 ? 0.0 : max( k, 0.001 ) ) : - max( k, 0.001 ); }`;
