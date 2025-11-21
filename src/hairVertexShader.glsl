varying vec3 vLocalPos;
varying vec3 vNormal;

void main() {
    vLocalPos = position;
    vNormal = normalize(normalMatrix * normal);

    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
}

