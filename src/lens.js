// Shared lens constants for the courtyard gather and the billboard shaders.

// 12-point Vogel disk.
export const VOGEL = [
  [0.2041241, 0.0], [-0.2606993, 0.2388219], [0.0399042, -0.4546878], [0.3285945, 0.4285934],
  [-0.6030114, -0.1066642], [0.5712250, -0.3633666], [-0.1910636, 0.7107470], [-0.3643790, -0.7015896],
  [0.7905567, 0.2887100], [-0.8224425, 0.3394923], [0.3964716, -0.8472368], [0.2929824, 0.9340742],
];

export const EXPOSURE = 1.05;

// GLSL port of three's ACESFilmicToneMapping (exposure baked in) plus a
// 0.002-LSB rational sRGB OETF (two hardware sqrts instead of three pows).
export const ACES_GLSL = /* glsl */`
  vec3 hd2dACES(vec3 color) {
    const mat3 inputMat = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
    const mat3 outputMat = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
    color = inputMat * (color * ${(EXPOSURE / 0.6).toFixed(6)});
    vec3 a = color * (color + 0.0245786) - 0.000090537;
    vec3 b = color * (0.983729 * color + 0.4329510) + 0.238081;
    return clamp(outputMat * (a / b), 0.0, 1.0);
  }
  vec3 fastSRGB(vec3 x) {
    vec3 s = sqrt(max(x, vec3(0.0)));
    vec3 u = sqrt(s);
    vec3 hi = (-0.0589295 + u * (0.0254304 + s * 1.1936674) + s * 1.6846965) / (1.0 + u * 1.7160628 + s * 0.1288031);
    return mix(hi, x * 12.92, vec3(lessThanEqual(x, vec3(0.0031308))));
  }
`;
