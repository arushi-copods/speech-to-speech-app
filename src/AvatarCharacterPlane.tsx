import { useFrame } from '@react-three/fiber'
import { OrbitControls, useGLTF } from '@react-three/drei'
import {
  BackSide,
  Box3,
  Color,
  DataTexture,
  FrontSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  Vector4,
} from 'three'
import { useLayoutEffect, useMemo, useRef } from 'react'

import eyeVertexShader from './eyeVertexShader.glsl?raw'
import eyeFragmentShader from './eyeFragmentShader.glsl?raw'
import hairVertexShader from './hairVertexShader.glsl?raw'
import hairFragmentShader from './hairFragmentShader.glsl?raw'

const modelUrl = '/facecap.glb' // Load from public folder
const hairModelUrl = '/beautiful_hair_1.glb'

interface AvatarCharacterPlaneProps {
  mouthOpen?: number
}

const AvatarCharacterPlane = ({ mouthOpen = 0 }: AvatarCharacterPlaneProps) => {
  const avatarGroup = useRef<Group>(null)
  const faceMeshRef = useRef<Mesh>(null)
  const hairMesh = useRef<Mesh>(null)
  const leftEyebrowRef = useRef<Mesh>(null)
  const rightEyebrowRef = useRef<Mesh>(null)
  const leftEyelashRef = useRef<Mesh>(null)
  const rightEyelashRef = useRef<Mesh>(null)

  // Cache morph target indices for common ARKit blendshapes
  const morphTargetIndicesRef = useRef<{
    jawOpen?: number
    mouthOpen?: number
    mouthFunnel?: number
    mouthPucker?: number
    mouthSmileL?: number
    mouthSmileR?: number
    eyeBlinkL?: number
    eyeBlinkR?: number
    eyeSquintL?: number
    eyeSquintR?: number
    browInnerUp?: number
    browDownL?: number
    browDownR?: number
  } | null>(null)

  // Blink state for natural, randomised blinking
  const blinkStateRef = useRef<{
    nextBlinkTime: number
    isBlinking: boolean
    blinkStartTime: number
    value: number
  }>({
    nextBlinkTime: 0,
    isBlinking: false,
    blinkStartTime: 0,
    value: 0,
  })

  // Smoothed mouth-open value (audio can be a bit jittery)
  const smoothedMouthRef = useRef(0)

  // Load GLB model with blendshapes/morphTargets
  const gltf = useGLTF(modelUrl, undefined, undefined, (loader) => {
    // Configure KTX2 loader for compressed textures
    const ktx2Loader = (window as any).__ktx2Loader
    if (ktx2Loader) {
      loader.setKTX2Loader(ktx2Loader)
    }
  })

  // Separate GLB for hair
  const hairGltf = useGLTF(hairModelUrl, undefined, undefined, (loader) => {
    const ktx2Loader = (window as any).__ktx2Loader
    if (ktx2Loader) {
      loader.setKTX2Loader(ktx2Loader)
    }
  })
  
  // Material for face with basic skin color
  const avatarMaterial = useMemo(
    () =>
      new MeshStandardMaterial({
        color: '#d4a788', // Skin tone
        roughness: 0.8,
        metalness: 0.0,
        side: FrontSide,
      }),
    []
  )

  // Dark material for eyebrows / lashes / facial hair (double-sided so always visible)
  const eyebrowMaterial = useMemo(
    () =>
      new MeshStandardMaterial({
        color: '#2b1a10',
        roughness: 0.5,
        metalness: 0.0,
        side: 2, // DoubleSide - render both sides
      }),
    []
  )

  // Material for eyelashes - slightly darker and more defined (double-sided)
  const eyelashMaterial = useMemo(
    () =>
      new MeshStandardMaterial({
        color: '#1a0f08',
        roughness: 0.3,
        metalness: 0.0,
        side: 2, // DoubleSide - render both sides
      }),
    []
  )

  // Material for lips - nice red/pink color (more vibrant)
  const lipMaterial = useMemo(
    () =>
      new MeshStandardMaterial({
        color: '#c91a4a', // More vibrant red-pink lip color
        roughness: 0.3,
        metalness: 0.2,
        side: FrontSide,
      }),
    []
  )

  // Store original eye textures to preserve them across re-renders
  const eyeTexturesRef = useRef<Map<string, any>>(new Map())

  // Eye material using procedural shader
  const eyeMaterial = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: eyeVertexShader,
        fragmentShader: eyeFragmentShader,
        side: BackSide, // Eye mesh is inside-out, render back side as front
        uniforms: {
          // Brighter iris tint; base color comes from GLTF texture
          u_irisColor: { value: new Color('#6b4e3d') }, // Realistic brown/hazel iris (most common)
          u_pupilColor: { value: new Color('#000000') }, // Pure black pupil
          u_scleraColor: { value: new Color('#ffffff') }, // Bright white sclera
          u_baseMap: { value: null },
          u_debugMode: { value: 0.0 }, // 0=normal, 1=UV, 2=distance, 3=region, 4=luminance, 5=texture variation
          u_uvBounds: { value: new Vector4(0, 1, 0, 1) }, // minU, maxU, minV, maxV
        },
      }),
    []
  )

  const hairUniforms = useMemo(
    () => ({
      u_time: { value: 0 },
      u_baseColor: { value: new Color('#3a2a1a') },
    }),
    []
  )

  const model = useMemo(() => gltf.scene.clone(true), [gltf])
  const hairModel = useMemo(() => hairGltf.scene.clone(true), [hairGltf])

  useLayoutEffect(() => {
    // Scale up the models (FaceCap is very small by default)
    model.scale.set(10, 10, 10)
    // Hair GLB is authored much smaller than the head – scale it more
    hairModel.scale.set(25, 25, 25)
    
    // Calculate head bounds first (after scaling) for position-based detection
    const headBounds = new Box3().setFromObject(model)
    const headSize = new Vector3()
    headBounds.getSize(headSize)
    
    // Find and configure all meshes in the model (first pass - apply materials)
    model.traverse((child: Object3D) => {
      if ((child as Mesh).isMesh) {
        const mesh = child as Mesh
        const name = mesh.name.toLowerCase()
        const parentName = mesh.parent ? mesh.parent.name.toLowerCase() : ''

        // Detailed debug info for each mesh so we can see
        // exactly what materials/textures/attrs it has.
        const mat = mesh.material as any
        const attrs = (mesh.geometry as any).attributes || {}
        console.log('🔎 Mesh full debug', {
          name: mesh.name,
          parentName: mesh.parent?.name,
          type: mesh.type,
          materialType: mat?.type,
          materialName: mat?.name,
          hasMap: !!mat?.map,
          mapName: mat?.map?.name,
          mapSourceFile: mat?.map?.sourceFile,
          color: mat?.color ? mat.color.getHexString?.() : undefined,
          geometryAttributes: Object.keys(attrs),
          morphTargetCount: mesh.morphTargetDictionary
            ? Object.keys(mesh.morphTargetDictionary).length
            : 0,
        })
        
        // Store reference to the main face mesh for blendshape control
        if (mesh.morphTargetDictionary && Object.keys(mesh.morphTargetDictionary).length > 0) {
          if (!faceMeshRef.current) {
            faceMeshRef.current = mesh
          }
          // Resolve & cache important morph target indices once
          if (!morphTargetIndicesRef.current) {
            const dict = mesh.morphTargetDictionary
            const resolve = (...keys: string[]) => {
              for (const key of keys) {
                if (key in dict) return dict[key]
              }
              return undefined
            }

            morphTargetIndicesRef.current = {
              jawOpen: resolve('jawOpen', 'JawOpen'),
              mouthOpen: resolve('mouthOpen', 'MouthOpen'),
              mouthFunnel: resolve('mouthFunnel', 'MouthFunnel'),
              mouthPucker: resolve('mouthPucker', 'MouthPucker'),
              mouthSmileL: resolve('mouthSmile_L', 'mouthSmileLeft'),
              mouthSmileR: resolve('mouthSmile_R', 'mouthSmileRight'),
              eyeBlinkL: resolve('eyeBlink_L', 'eyeBlinkLeft'),
              eyeBlinkR: resolve('eyeBlink_R', 'eyeBlinkRight'),
              eyeSquintL: resolve('eyeSquint_L', 'eyeSquintLeft'),
              eyeSquintR: resolve('eyeSquint_R', 'eyeSquintRight'),
              browInnerUp: resolve('browInnerUp'),
              browDownL: resolve('browDown_L', 'browDownLeft'),
              browDownR: resolve('browDown_R', 'browDownRight'),
            }
          }
        }
        
        // Apply procedural eyes / brows / teeth / skin materials
        console.log(`🔎 Mesh: ${mesh.name}, Parent: ${parentName}`)
        const isEye =
          parentName.includes('eye') ||
          name.includes('eye') ||
          name === 'mesh_0' ||
          name === 'mesh_1'
        const isBrow =
          name.includes('brow') ||
          name.includes('eyebrow') ||
          parentName.includes('brow') ||
          parentName.includes('eyebrow')
        const isLash =
          name.includes('lash') ||
          name.includes('eyelash') ||
          parentName.includes('lash') ||
          parentName.includes('eyelash')
        // More aggressive lip detection
        const isLip =
          name.includes('lip') ||
          name.includes('mouth') ||
          name.includes('oral') ||
          parentName.includes('lip') ||
          parentName.includes('mouth') ||
          parentName.includes('oral')
        
        // Also check if mesh is in mouth region (position-based detection)
        // Note: This is a fallback if name-based detection doesn't work
        let isInMouthRegion = false
        try {
          const meshBounds = new Box3().setFromObject(mesh)
          const meshCenter = new Vector3()
          meshBounds.getCenter(meshCenter)
          isInMouthRegion = 
            meshCenter.y < headSize.y * 0.1 && // Below center
            meshCenter.y > -headSize.y * 0.2 && // Not too low
            Math.abs(meshCenter.x) < headSize.x * 0.2 && // Near center horizontally
            meshCenter.z > headSize.z * 0.2 // Forward (front of face)
        } catch (e) {
          // Ignore errors in position calculation
        }
        const isTeeth =
          parentName.includes('teeth') || name.includes('teeth')

        if (isEye) {
          // Create a unique material instance for each eye mesh
          const originalMat = mesh.material as any
          const eyeMatInstance = eyeMaterial.clone()
          
          // Eye mesh is inside-out, so render back side as front
          eyeMatInstance.side = BackSide
          
          // Check if we've already stored the texture for this mesh
          let textureToUse = eyeTexturesRef.current.get(mesh.name)
          
          // If not stored, try to get it from the current material
          if (!textureToUse && originalMat) {
            // Check if it's still the original material with a map
            if (originalMat.map) {
              textureToUse = originalMat.map
              eyeTexturesRef.current.set(mesh.name, textureToUse)
              console.log(`👁️ Eye texture found and stored for ${mesh.name}`)
            } else if (originalMat.type === 'ShaderMaterial' && originalMat.uniforms?.u_baseMap?.value) {
              // Material was already converted, use the stored texture
              textureToUse = originalMat.uniforms.u_baseMap.value
              eyeTexturesRef.current.set(mesh.name, textureToUse)
              console.log(`👁️ Eye texture retrieved from shader for ${mesh.name}`)
            }
          }
          
          // Use stored texture or create default
          if (textureToUse) {
            eyeMatInstance.uniforms.u_baseMap.value = textureToUse
            console.log(`👁️ Eye texture found for ${mesh.name}`, {
              textureSize: textureToUse.image?.width + 'x' + textureToUse.image?.height,
              textureType: textureToUse.type
            })
          } else {
            // Create a default white texture if none exists (1x1 white pixel)
            const whitePixel = new Uint8Array([255, 255, 255, 255])
            const defaultTexture = new DataTexture(whitePixel, 1, 1)
            defaultTexture.needsUpdate = true
            eyeMatInstance.uniforms.u_baseMap.value = defaultTexture
            eyeTexturesRef.current.set(mesh.name, defaultTexture)
            console.log(`👁️ Using default texture for ${mesh.name}`)
          }

          // DEBUG: Log geometry info to understand UV layout and normalize UVs
          const geometry = mesh.geometry as any
          let uvBounds = [0, 1, 0, 1] // Default normalized bounds
          if (geometry.attributes && geometry.attributes.uv) {
            const uvArray = geometry.attributes.uv.array
            const uvCount = uvArray.length / 2
            let minU = Infinity, maxU = -Infinity
            let minV = Infinity, maxV = -Infinity
            for (let i = 0; i < uvCount; i++) {
              const u = uvArray[i * 2]
              const v = uvArray[i * 2 + 1]
              minU = Math.min(minU, u)
              maxU = Math.max(maxU, u)
              minV = Math.min(minV, v)
              maxV = Math.max(maxV, v)
            }
            uvBounds = [minU, maxU, minV, maxV]
            console.log(`🔍 Eye UV bounds for ${mesh.name}:`, {
              uRange: [minU.toFixed(3), maxU.toFixed(3)],
              vRange: [minV.toFixed(3), maxV.toFixed(3)],
              centerU: ((minU + maxU) / 2).toFixed(3),
              centerV: ((minV + maxV) / 2).toFixed(3),
            })
          }
          
          // Pass UV bounds to shader for normalization (minU, maxU, minV, maxV)
          eyeMatInstance.uniforms.u_uvBounds = {
            value: new Vector4(uvBounds[0], uvBounds[1], uvBounds[2], uvBounds[3])
          }

          // Enable debug mode (change to 1-5 to see different debug views)
          // 0 = normal, 1 = UV, 2 = distance, 3 = region, 4 = luminance, 5 = texture variation
          eyeMatInstance.uniforms.u_debugMode.value = 0.0 // Normal rendering with realistic colors

          mesh.material = eyeMatInstance
          console.log(`👁️ Eye shader applied to ${mesh.name} (debug mode: ${eyeMatInstance.uniforms.u_debugMode.value})`)
        } else if (isBrow) {
          console.log(`👀 Brow material applied to ${mesh.name}`)
          mesh.material = eyebrowMaterial
        } else if (isLash) {
          console.log(`👀 Eyelash material applied to ${mesh.name}`)
          mesh.material = eyelashMaterial
        } else if (isLip || (isInMouthRegion && !isTeeth && !isEye)) {
          console.log(`💋 Lip material applied to ${mesh.name} (detected: ${isLip ? 'name' : 'position'})`)
          mesh.material = lipMaterial
        } else if (isTeeth) {
          console.log(`🦷 Teeth shader applied to ${mesh.name}`)
          mesh.material = new MeshStandardMaterial({
            color: '#f4f4fb',
            roughness: 0.3,
            metalness: 0.0,
          })
        } else {
          // Use a soft skin-like material for the rest of the face/neck/head.
          // This gives a consistent look even when GLTF textures fail to load.
          mesh.material = avatarMaterial
        }
        
        mesh.castShadow = true
        mesh.receiveShadow = true
      }
    })
    
    // Center the model
    const center = new Vector3()
    headBounds.getCenter(center)
    model.position.sub(center)
    
    // Recalculate head bounds after centering
    const centeredHeadBounds = new Box3().setFromObject(model)
    const centeredHeadSize = new Vector3()
    centeredHeadBounds.getSize(centeredHeadSize)
    const centeredHeadCenter = new Vector3()
    centeredHeadBounds.getCenter(centeredHeadCenter)
    
    console.log('📍 Centered head bounds:', {
      center: centeredHeadCenter,
      size: centeredHeadSize,
      min: centeredHeadBounds.min,
      max: centeredHeadBounds.max
    })
    
    // Now find eye positions from the CENTERED model (use local positions)
    const eyePositions: Vector3[] = []
    model.traverse((child: Object3D) => {
      if ((child as Mesh).isMesh) {
        const mesh = child as Mesh
        const name = mesh.name.toLowerCase()
        const parentName = mesh.parent ? mesh.parent.name.toLowerCase() : ''
        const isEye =
          parentName.includes('eye') ||
          name.includes('eye') ||
          name === 'mesh_0' ||
          name === 'mesh_1'
        
        if (isEye) {
          // Get local position of eye mesh (model is now centered at origin)
          const eyeBounds = new Box3().setFromObject(mesh)
          const eyeCenter = new Vector3()
          eyeBounds.getCenter(eyeCenter)
          
          // Transform local center to world space (accounting for mesh hierarchy)
          mesh.updateMatrixWorld(true)
          const worldEyePos = new Vector3()
          worldEyePos.copy(eyeCenter)
          worldEyePos.applyMatrix4(mesh.matrixWorld)
          
          // Use the transformed position - this is in the same coordinate space as the centered model
          eyePositions.push(worldEyePos.clone())
          console.log(`👁️ Eye position: ${mesh.name} - local:`, eyeCenter, '→ world:', worldEyePos)
        }
      }
    })

    // Keep hair in the same coordinate space as the head
    hairModel.position.sub(center)

    // Scale hair relative to head height so it isn't tiny

    const hairBounds = new Box3().setFromObject(hairModel)
    const hairSize = new Vector3()
    hairBounds.getSize(hairSize)

    if (hairSize.y > 0.0001) {
      const scaleFactor = (headSize.y / hairSize.y) * 0.9
      hairModel.scale.multiplyScalar(scaleFactor)
    }

    // Lower the hair slightly so it hugs the scalp instead of floating
    hairModel.position.y -= headSize.y * 0.08

    // Give all hair meshes a darker hair-like material
    hairModel.traverse((child: Object3D) => {
      if ((child as Mesh).isMesh) {
        const m = child as Mesh
        m.material = new MeshStandardMaterial({
          color: '#3a2a1a',
          roughness: 0.5,
          metalness: 0.0,
        })
        m.castShadow = true
        m.receiveShadow = true
      }
    })

    // Create procedural eyebrows - positioned relative to centered face
    if (leftEyebrowRef.current && rightEyebrowRef.current) {
      // Make eyebrows MUCH larger and more visible
      const browWidth = Math.max(centeredHeadSize.x * 0.15, 1.0) // 15% of head width, min 1.0
      const browHeight = Math.max(centeredHeadSize.y * 0.04, 0.15) // 4% of head height, min 0.15
      
      // Left eyebrow
      const leftBrowGeometry = new PlaneGeometry(browWidth, browHeight, 8, 1)
      leftEyebrowRef.current.geometry = leftBrowGeometry
      leftEyebrowRef.current.material = eyebrowMaterial
      
      // Use eye positions if available, otherwise use head-relative positioning
      if (eyePositions.length >= 2) {
        const sortedEyes = [...eyePositions].sort((a, b) => a.x - b.x)
        const leftEyePos = sortedEyes[0]
        // Position eyebrow above eye - check if z is negative and flip if needed
        const eyeZ = leftEyePos.z < 0 ? Math.abs(leftEyePos.z) : leftEyePos.z
        leftEyebrowRef.current.position.set(
          leftEyePos.x,                              // Same x as eye
          leftEyePos.y + centeredHeadSize.y * 0.08,  // Above eye (8% of head height)
          eyeZ + centeredHeadSize.z * 0.02           // Slightly forward (use positive z)
        )
        console.log(`👁️ Left eye at: ${leftEyePos.x.toFixed(2)}, ${leftEyePos.y.toFixed(2)}, ${leftEyePos.z.toFixed(2)} → brow at z: ${eyeZ + centeredHeadSize.z * 0.02}`)
      } else {
        // Fallback: position relative to centered head (head center is at origin)
        leftEyebrowRef.current.position.set(
          -centeredHeadSize.x * 0.18,  // Left side
          centeredHeadSize.y * 0.15,   // Above center
          centeredHeadSize.z * 0.32    // Forward
        )
        console.log('⚠️ Using fallback position for left eyebrow')
      }
      // Rotate to face forward (plane default is facing +Z, rotate to face camera)
      // Adjust rotation based on face orientation
      leftEyebrowRef.current.rotation.set(-0.3, 0, 0) // Pitch down slightly to follow brow curve
      leftEyebrowRef.current.visible = true
      leftEyebrowRef.current.castShadow = true
      leftEyebrowRef.current.receiveShadow = true
      console.log('✅ Left eyebrow created at:', leftEyebrowRef.current.position, 'size:', browWidth, 'x', browHeight)
      
      // Right eyebrow
      const rightBrowGeometry = new PlaneGeometry(browWidth, browHeight, 8, 1)
      rightEyebrowRef.current.geometry = rightBrowGeometry
      rightEyebrowRef.current.material = eyebrowMaterial
      
      if (eyePositions.length >= 2) {
        const sortedEyes = [...eyePositions].sort((a, b) => a.x - b.x)
        const rightEyePos = sortedEyes[1]
        const eyeZ = rightEyePos.z < 0 ? Math.abs(rightEyePos.z) : rightEyePos.z
        rightEyebrowRef.current.position.set(
          rightEyePos.x,                              // Same x as eye
          rightEyePos.y + centeredHeadSize.y * 0.08,  // Above eye
          eyeZ + centeredHeadSize.z * 0.02            // Slightly forward (use positive z)
        )
        console.log(`👁️ Right eye at: ${rightEyePos.x.toFixed(2)}, ${rightEyePos.y.toFixed(2)}, ${rightEyePos.z.toFixed(2)} → brow at z: ${eyeZ + centeredHeadSize.z * 0.02}`)
      } else {
        rightEyebrowRef.current.position.set(
          centeredHeadSize.x * 0.18,   // Right side
          centeredHeadSize.y * 0.15,   // Above center
          centeredHeadSize.z * 0.32     // Forward
        )
        console.log('⚠️ Using fallback position for right eyebrow')
      }
      rightEyebrowRef.current.rotation.set(-0.3, 0, 0) // Pitch down slightly
      rightEyebrowRef.current.visible = true
      rightEyebrowRef.current.castShadow = true
      rightEyebrowRef.current.receiveShadow = true
      console.log('✅ Right eyebrow created at:', rightEyebrowRef.current.position, 'size:', browWidth, 'x', browHeight)
    }

    // Create procedural eyelashes - positioned relative to centered face
    if (leftEyelashRef.current && rightEyelashRef.current) {
      // Make eyelashes MUCH larger and more visible
      const lashWidth = Math.max(centeredHeadSize.x * 0.12, 0.8) // 12% of head width, min 0.8
      const lashHeight = Math.max(centeredHeadSize.y * 0.03, 0.12) // 3% of head height, min 0.12
      
      // Left eyelash
      const leftLashGeometry = new PlaneGeometry(lashWidth, lashHeight, 6, 1)
      leftEyelashRef.current.geometry = leftLashGeometry
      leftEyelashRef.current.material = eyelashMaterial
      
      // Use eye positions if available, otherwise use head-relative positioning
      if (eyePositions.length >= 2) {
        const sortedEyes = [...eyePositions].sort((a, b) => a.x - b.x)
        const leftEyePos = sortedEyes[0]
        const eyeZ = leftEyePos.z < 0 ? Math.abs(leftEyePos.z) : leftEyePos.z
        // Position eyelash on upper eyelid
        leftEyelashRef.current.position.set(
          leftEyePos.x,                              // Same x as eye
          leftEyePos.y + centeredHeadSize.y * 0.03, // Slightly above eye
          eyeZ + centeredHeadSize.z * 0.01          // Slightly forward (use positive z)
        )
      } else {
        leftEyelashRef.current.position.set(
          -centeredHeadSize.x * 0.18, // Left side
          centeredHeadSize.y * 0.08,  // Slightly above center
          centeredHeadSize.z * 0.32    // Forward
        )
        console.log('⚠️ Using fallback position for left eyelash')
      }
      // Rotate to follow eyelid curve
      leftEyelashRef.current.rotation.set(0.2, 0, 0) // Slight pitch
      leftEyelashRef.current.visible = true
      leftEyelashRef.current.castShadow = true
      leftEyelashRef.current.receiveShadow = true
      console.log('✅ Left eyelash created at:', leftEyelashRef.current.position, 'size:', lashWidth, 'x', lashHeight)
      
      // Right eyelash
      const rightLashGeometry = new PlaneGeometry(lashWidth, lashHeight, 6, 1)
      rightEyelashRef.current.geometry = rightLashGeometry
      rightEyelashRef.current.material = eyelashMaterial
      
      if (eyePositions.length >= 2) {
        const sortedEyes = [...eyePositions].sort((a, b) => a.x - b.x)
        const rightEyePos = sortedEyes[1]
        const eyeZ = rightEyePos.z < 0 ? Math.abs(rightEyePos.z) : rightEyePos.z
        rightEyelashRef.current.position.set(
          rightEyePos.x,                              // Same x as eye
          rightEyePos.y + centeredHeadSize.y * 0.03,  // Slightly above eye
          eyeZ + centeredHeadSize.z * 0.01            // Slightly forward (use positive z)
        )
      } else {
        rightEyelashRef.current.position.set(
          centeredHeadSize.x * 0.18,  // Right side
          centeredHeadSize.y * 0.08,  // Slightly above center
          centeredHeadSize.z * 0.32    // Forward
        )
        console.log('⚠️ Using fallback position for right eyelash')
      }
      rightEyelashRef.current.rotation.set(0.2, 0, 0) // Slight pitch
      rightEyelashRef.current.visible = true
      rightEyelashRef.current.castShadow = true
      rightEyelashRef.current.receiveShadow = true
      console.log('✅ Right eyelash created at:', rightEyelashRef.current.position, 'size:', lashWidth, 'x', lashHeight)
    }
  }, [model, hairModel, avatarMaterial, eyeMaterial, eyebrowMaterial, eyelashMaterial])

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime

    // --- Update high-level animation drivers ---

    // Smooth mouth-open value (fast attack, slower release)
    {
      const target = Math.min(mouthOpen * 1.4, 1) // exaggerate slightly
      const current = smoothedMouthRef.current
      const isOpening = target > current
      const attack = 0.35
      const release = 0.75
      const factor = isOpening ? attack : release
      smoothedMouthRef.current = current * factor + target * (1 - factor)
    }

    // Natural blink with random timing and quick open/close
    {
      const blink = blinkStateRef.current
      if (blink.nextBlinkTime === 0) {
        blink.nextBlinkTime = elapsed + 2 + Math.random() * 3 // first blink in 2–5s
      }

      if (!blink.isBlinking && elapsed >= blink.nextBlinkTime) {
        blink.isBlinking = true
        blink.blinkStartTime = elapsed
      }

      if (blink.isBlinking) {
        const duration = 0.14 // full blink ≈140ms
        const t = (elapsed - blink.blinkStartTime) / duration

        if (t >= 1) {
          blink.isBlinking = false
          blink.value = 0
          blink.nextBlinkTime = elapsed + 2 + Math.random() * 4 // 2–6s between blinks
        } else {
          // 0 → 1 → 0 curve
          const clampedT = Math.min(Math.max(t, 0), 1)
          blink.value = Math.sin(clampedT * Math.PI)
        }
      }
    }

    // Gentle idle animation
    if (avatarGroup.current) {
      avatarGroup.current.rotation.y = Math.sin(elapsed * 0.05) * 0.1
      avatarGroup.current.position.y = Math.sin(elapsed * 0.6) * 0.02
    }

    // Animate hair
    if (hairMesh.current) {
      const mat = hairMesh.current.material as ShaderMaterial
      if (mat.uniforms.u_time) {
        mat.uniforms.u_time.value = elapsed
      }
    }

    // Apply blendshapes for facial animation
    if (faceMeshRef.current && faceMeshRef.current.morphTargetInfluences && faceMeshRef.current.morphTargetDictionary) {
      const influences = faceMeshRef.current.morphTargetInfluences
      const indices = morphTargetIndicesRef.current || {}

      const mouthValue = smoothedMouthRef.current
      const blinkValue = blinkStateRef.current.value

      // --- Mouth & jaw ---
      
      if (indices.jawOpen != null) {
        influences[indices.jawOpen] = mouthValue
      }
      if (indices.mouthOpen != null) {
        influences[indices.mouthOpen] = mouthValue
      }

      // When the mouth is very open, blend in a bit of "funnel" / "pucker"
      const wideOpen = Math.max(0, mouthValue - 0.5) * 2
      if (indices.mouthFunnel != null) {
        influences[indices.mouthFunnel] = wideOpen * 0.6
      }
      if (indices.mouthPucker != null) {
        influences[indices.mouthPucker] = wideOpen * 0.4
      }

      // Friendly smile while talking
      const smile = mouthValue > 0.2 ? (mouthValue - 0.2) * 0.7 : 0
      if (indices.mouthSmileL != null) {
        influences[indices.mouthSmileL] = smile
      }
      if (indices.mouthSmileR != null) {
        influences[indices.mouthSmileR] = smile
      }

      // --- Eyes ---
      const blinkAmount = blinkValue

      if (indices.eyeBlinkL != null) {
        influences[indices.eyeBlinkL] = blinkAmount
      }
      if (indices.eyeBlinkR != null) {
        influences[indices.eyeBlinkR] = blinkAmount
      }
      if (indices.eyeSquintL != null) {
        influences[indices.eyeSquintL] = blinkAmount * 0.35
      }
      if (indices.eyeSquintR != null) {
        influences[indices.eyeSquintR] = blinkAmount * 0.35
      }

      // --- Brows: subtle idle motion plus reaction to mouth ---
      const browIdle = 0.04 * Math.sin(elapsed * 0.8)
      const browLift = mouthValue * 0.15

      if (indices.browInnerUp != null) {
        influences[indices.browInnerUp] = browLift + Math.max(0, browIdle)
      }
      if (indices.browDownL != null) {
        influences[indices.browDownL] = Math.max(0, -browIdle) * 0.5
      }
      if (indices.browDownR != null) {
        influences[indices.browDownR] = Math.max(0, -browIdle) * 0.5
      }
    }
  })

  return (
    <>
      <group ref={avatarGroup} rotation={[0, 0, 0]} position={[0, 0, 0]}>
        <primitive object={model} />

        {/* Imported hair from GLB */}
        <primitive object={hairModel} />
        
        {/* Optional procedural hair cap (kept for extra volume, but can be removed) */}
        <mesh ref={hairMesh} position={[0, 0.32, 0]}>
          <sphereGeometry args={[0.6, 64, 64]} />
          <shaderMaterial
            vertexShader={hairVertexShader}
            fragmentShader={hairFragmentShader}
            uniforms={hairUniforms}
            transparent={false}
          />
        </mesh>

        {/* Procedural eyebrows */}
        <mesh ref={leftEyebrowRef} />
        <mesh ref={rightEyebrowRef} />

        {/* Procedural eyelashes */}
        <mesh ref={leftEyelashRef} />
        <mesh ref={rightEyelashRef} />
      </group>

      {/* Balanced lighting */}
      <ambientLight intensity={0.9} />
      <directionalLight position={[2, 3, 5]} intensity={0.5} castShadow />
      <directionalLight position={[-2, 2, 3]} intensity={0.5} />
      <pointLight position={[0, 0, 3]} intensity={0.5} />

      <OrbitControls
        enablePan
        enableRotate
        enableZoom
      />
    </>
  )
}

export default AvatarCharacterPlane
