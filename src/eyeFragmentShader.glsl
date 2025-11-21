precision highp float;

varying vec2 vUv;
varying vec3 vNormal;

uniform vec3 u_irisColor;
uniform vec3 u_pupilColor;
uniform vec3 u_scleraColor;
uniform sampler2D u_baseMap;
uniform float u_debugMode; // 0 = normal, 1 = UV, 2 = distance, 3 = region, 4 = luminance
uniform vec4 u_uvBounds; // minU, maxU, minV, maxV - for normalizing UVs

// Eye shader that uses texture brightness to determine regions
// Darkest = pupil, mid = iris, brightest = sclera
// Falls back to UV-based regions if texture is uniform

void main() {
    // Normalize UVs from pixel coordinates to 0-1 range
    vec2 normalizedUv;
    if (u_uvBounds.w > 0.0) {
        // u_uvBounds contains: minU, maxU, minV, maxV
        float uRange = u_uvBounds.y - u_uvBounds.x;
        float vRange = u_uvBounds.w - u_uvBounds.z;
        normalizedUv = vec2(
            (vUv.x - u_uvBounds.x) / uRange,
            (vUv.y - u_uvBounds.z) / vRange
        );
    } else {
        // Fallback: assume UVs are already normalized
        normalizedUv = vUv;
    }
    
    // Sample the base texture using original UVs (texture expects pixel coords)
    vec3 baseColor = texture2D(u_baseMap, vUv).rgb;
    float lum = dot(baseColor, vec3(0.299, 0.587, 0.114));
    
    // Center normalized UV coordinates for fallback/pattern generation
    vec2 centeredUv = normalizedUv - vec2(0.5, 0.5);
    float distFromCenter = length(centeredUv);
    
    // Always use procedural regions for consistent, realistic human eyes
    // Normalize distance - max possible distance from center in 0-1 UV space is 0.707 (diagonal)
    float normalizedDist = distFromCenter / 0.707;
    
    vec3 color;
    
    // ALWAYS use procedural regions for consistent, realistic human eyes
    {
        // Realistic human eye proportions
        // Make iris larger and more visible (typical iris is 10-13mm, pupil 2-4mm)
        // Using larger values to ensure regions are visible
        float pupilRadius = 0.15;    // Pupil size (increased for visibility)
        float irisRadius = 0.35;     // Iris size (increased for visibility)
        float limbalRing = 0.38;     // Dark ring around iris edge
        
        if (normalizedDist < pupilRadius) {
            // Pupil (center) - deep black, slightly larger in center for realism
            float pupilEdge = smoothstep(pupilRadius * 0.7, pupilRadius, normalizedDist);
            color = mix(u_pupilColor, u_pupilColor * 0.7, pupilEdge * 0.3);
        } else if (normalizedDist < irisRadius) {
            // Iris (middle ring) - detailed and realistic with visible patterns
            float irisT = (normalizedDist - pupilRadius) / (irisRadius - pupilRadius);
            float angle = atan(centeredUv.y, centeredUv.x);
            
            // Strong radial iris pattern (like real iris fibers) - make it more visible
            float radialLines = sin(angle * 16.0) * 0.5 + 0.5;
            float radialDetail = sin(angle * 32.0 + normalizedDist * 15.0) * 0.4 + 0.6;
            
            // Concentric rings - more pronounced
            float rings = sin(normalizedDist * 25.0) * 0.2 + 0.8;
            
            // Base iris color with depth - realistic brown/hazel tones
            vec3 irisBase = mix(u_irisColor * 0.6, u_irisColor * 1.1, irisT);
            
            // Add strong radial variation (darker near pupil, lighter near edge)
            float radialVariation = radialLines * radialDetail;
            irisBase *= mix(0.7, 1.2, radialVariation);
            irisBase *= rings;
            
            // Realistic color variation for brown/hazel eyes
            // Brown eyes have golden/yellow highlights and darker brown base
            vec3 irisVariation = mix(
                u_irisColor * vec3(0.9, 0.85, 0.8),   // Darker brown near center
                u_irisColor * vec3(1.15, 1.1, 0.95),  // Lighter golden-brown near edge
                irisT
            );
            irisBase = mix(irisBase, irisVariation, 0.5);
            
            // Add subtle golden/yellow flecks (common in brown/hazel eyes)
            float flecks = sin(angle * 6.0 + normalizedDist * 20.0) * 
                          sin(angle * 4.0 - normalizedDist * 15.0);
            flecks = smoothstep(0.4, 0.6, flecks);
            vec3 goldenFlecks = vec3(1.2, 1.1, 0.9); // Golden color
            irisBase = mix(irisBase, irisBase * goldenFlecks, flecks * 0.2);
            
            // Add some darker spots/patterns for realism
            float spots = sin(angle * 8.0 + normalizedDist * 12.0) * 
                         sin(angle * 5.0 - normalizedDist * 8.0);
            spots = smoothstep(0.3, 0.7, spots);
            irisBase *= (1.0 - spots * 0.15);
            
            color = irisBase;
        } else if (normalizedDist < limbalRing) {
            // Limbal ring - dark border between iris and sclera
            float ringT = (normalizedDist - irisRadius) / (limbalRing - irisRadius);
            vec3 limbalColor = mix(u_irisColor * 0.4, u_scleraColor, ringT);
            color = limbalColor;
        } else {
            // Sclera (outer) - bright white with very subtle details
            vec3 scleraBase = vec3(1.0, 1.0, 1.0); // Pure white base
            
            // Very subtle veins pattern (barely visible)
            float veinX = sin(centeredUv.x * 35.0 + centeredUv.y * 6.0);
            float veinY = sin(centeredUv.y * 30.0 + centeredUv.x * 4.0);
            float veins = (veinX * veinY) * 0.5 + 0.5;
            veins = pow(veins, 12.0); // Make veins extremely subtle
            
            // Very slight pinkish tint near inner corners (realistic)
            float cornerDist = length(centeredUv - vec2(0.25, 0.25));
            float cornerTint = exp(-cornerDist * 3.0) * 0.08;
            
            // Apply very subtle variations
            color = mix(scleraBase, scleraBase * vec3(0.99, 0.98, 0.98), veins * 0.1);
            color += vec3(cornerTint * 0.03, 0.0, cornerTint * 0.01);
            
            // Ensure it stays bright white
            color = max(color, vec3(0.95, 0.95, 0.95));
        }
    }

    // DEBUG MODE - Visualize different aspects
    if (u_debugMode > 0.5) {
        if (u_debugMode < 1.5) {
            // Debug 1: Show normalized UV coordinates as colors
            color = vec3(normalizedUv, 0.0);
        } else if (u_debugMode < 2.5) {
            // Debug 2: Show distance from center (using normalized UVs)
            color = vec3(normalizedDist);
        } else if (u_debugMode < 3.5) {
            // Debug 3: Show regions (red=pupil, green=iris, yellow=limbal ring, blue=sclera)
            float pupilRadius = 0.08;
            float irisRadius = 0.20;
            float limbalRing = 0.22;
            if (normalizedDist < pupilRadius) {
                color = vec3(1.0, 0.0, 0.0); // Red = pupil
            } else if (normalizedDist < irisRadius) {
                color = vec3(0.0, 1.0, 0.0); // Green = iris
            } else if (normalizedDist < limbalRing) {
                color = vec3(1.0, 1.0, 0.0); // Yellow = limbal ring
            } else {
                color = vec3(0.0, 0.0, 1.0); // Blue = sclera
            }
        } else if (u_debugMode < 4.5) {
            // Debug 4: Show luminance
            color = vec3(lum);
        } else {
            // Debug 5: Show texture variation detection (always false since we use procedural)
            color = vec3(1.0, 0.0, 0.0); // Red = using procedural regions
        }
    } else {
        // Normal rendering with realistic lighting
        vec3 n = normalize(vNormal);
        
        // Main light from top-left
        vec3 lightDir = normalize(vec3(0.3, 0.7, 0.5));
        float diff = max(dot(n, lightDir), 0.0);
        
        // Ambient + diffuse lighting
        float ambient = 0.6; // Increased ambient to preserve colors
        float lighting = ambient + (1.0 - ambient) * diff;
        color *= lighting;
        
        // Realistic specular highlight (like light reflection on wet eye surface)
        // Position highlight in upper-left quadrant
        vec2 hlUv = centeredUv - vec2(-0.15, 0.2);
        float highlightDist = length(hlUv);
        
        // Main highlight (bright, sharp)
        float mainHighlight = exp(-highlightDist * highlightDist * 40.0);
        
        // Secondary softer highlight
        vec2 hlUv2 = centeredUv - vec2(-0.1, 0.15);
        float highlight2 = exp(-dot(hlUv2, hlUv2) * 25.0) * 0.3;
        
        // Add highlights (stronger on iris/pupil, softer on sclera)
        float highlightStrength = 1.0 - smoothstep(0.15, 0.35, normalizedDist);
        color += (mainHighlight + highlight2) * vec3(1.0, 1.0, 0.98) * (0.4 + highlightStrength * 0.3);
        
        // Subtle rim lighting for depth
        float rim = 1.0 - abs(dot(n, normalize(vec3(0.0, 0.0, 1.0))));
        rim = pow(rim, 3.0);
        color += rim * vec3(0.05, 0.05, 0.08);
    }

    gl_FragColor = vec4(color, 1.0);
}
