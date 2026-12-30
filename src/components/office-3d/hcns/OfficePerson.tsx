"use client";
import { CapsuleGeometry, SphereGeometry } from "three";
import { materials } from "./RoomFurniture";

// Dùng chung hình học. Mỗi người có vật liệu riêng để hiệu ứng chuyển tầng không ảnh hưởng người khác.
const head = new SphereGeometry(.17, 12, 8);
const body = new CapsuleGeometry(.2, .34, 3, 8);
const leg = new CapsuleGeometry(.075, .34, 2, 6);
const bentLeg = new CapsuleGeometry(.068, .27, 2, 6);

export function OfficePerson({ selected, seated = false }: { selected: boolean; seated?: boolean }) {
  return (
    <group name="office-person">
      <mesh geometry={head} position={[0, seated ? 1.19 : 1.28, seated ? -.06 : 0]} castShadow>
        <meshStandardMaterial color="#d7bfa5" roughness={.9} />
      </mesh>
      <mesh geometry={body} scale-y={seated ? .8 : 1} position={[0, seated ? .79 : .86, seated ? -.035 : 0]} castShadow>
        <meshStandardMaterial color={selected ? materials.accent : "#718c94"} roughness={.9} />
      </mesh>
      {[-.1,.1].map(x => <group key={x} position-x={x}>
        {seated && <mesh geometry={bentLeg} rotation-x={Math.PI/2} position={[0,.57,-.16]} castShadow>
          <meshStandardMaterial color={materials.metal} roughness={.9} />
        </mesh>}
        <mesh geometry={leg} position={[0,.3,seated ? -.31 : 0]} castShadow>
          <meshStandardMaterial color={materials.metal} roughness={.9} />
        </mesh>
      </group>)}
    </group>
  );
}
