"use client";
import type { EquipmentKind } from "@/lib/office-3d/hcns-layout";
import { useMemo, useState } from "react";
import { useCursor } from "@react-three/drei";
import { Shape } from "three";
import { useTheme } from "next-themes";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { BUILDING_ROOMS, floorElevation, type FloorSelection } from "@/lib/office-3d/building-layout";
import { occupantPosition, placementSize, placementError, type PlacementDraft } from "@/lib/office-3d/placement";
import type { PlacedObject } from "@/lib/office-3d/building-mapping";
import { OfficeChair } from "../hcns/OfficeChair";
import { OfficePerson } from "../hcns/OfficePerson";
import { Desk, EquipmentDisplay } from "../hcns/RoomFurniture";
import { FloorLayer } from "./BuildingModel";

export function PlacedObjects({ objects,floor,detail,roomKey,selected,person,onPerson,onSelect,onFocusPoint,onEquipment,activeEquipment,activeAsset,draft,moving,onPlace }: {
  objects:PlacedObject[];floor:FloorSelection;detail:boolean;roomKey:string|null;selected:string|null;
  person:number|null;onPerson:(key:string,id:number)=>void;
  onSelect:(key:string)=>void;
  onFocusPoint:(key:string)=>void;
  onEquipment:(key:string,kind:EquipmentKind,focus:boolean,assetId?:number)=>void; activeEquipment?:EquipmentKind; activeAsset?:number;draft:PlacementDraft|null;moving:boolean;onPlace:(x:number,z:number)=>void;
}) {
  const canvas = useThree(state => state.gl.domElement);
  const { resolvedTheme } = useTheme();
  const placing = Boolean(draft);
  // Vật liệu WebGL cần giá trị màu thực. Chỉ đọc theme khi bắt đầu bố trí hoặc đổi giao diện.
  const validColor = useMemo(() => {
    if (!placing) return undefined;
    const themeRoot = canvas.closest(resolvedTheme === "dark" ? ".dark" : ".light") ?? document.documentElement;
    return getComputedStyle(themeRoot).getPropertyValue("--color-positive-mark").trim();
  }, [canvas, placing, resolvedTheme]);
  const room = BUILDING_ROOMS.find(r=>r.key===draft?.roomKey);
  const [hovered,setHovered]=useState<string|null>(null);
  useCursor(Boolean(hovered)&&!draft);
  const surface = useMemo(()=>{
    const s=new Shape();room?.outline.forEach(([x,z],i)=>i ? s.lineTo(x,-z):s.moveTo(x,-z));if(room?.outline.length)s.closePath();return s;
  },[room]);
  function place(e:ThreeEvent<MouseEvent>) {
    e.stopPropagation();if(!room || !moving || e.button !== 0 || e.delta >= 5)return;
    onPlace(Number((e.point.x-room.x).toFixed(2)),Number((e.point.z-room.z).toFixed(2)));
  }
  const invalid=draft?.point ? placementError(draft.roomKey,{...draft,...draft.point},objects.filter(o=>o.roomKey===draft.roomKey&&o.id!==draft.id)) : null;
  return <>
    {objects.map(saved=>{
      // Chỉ thay hình học trong bản nháp. Giữ dữ liệu người và tài sản đã lọc theo quyền.
      const editing = draft?.id === saved.id && draft.kind === "BAN" && draft.point;
      const o = editing ? {
        ...saved, ...editing, angle: draft.angle, model: draft.model, chair: draft.chair,
        width: draft.width, depth: draft.depth,
      } : saved;
      const r=BUILDING_ROOMS.find(r=>r.key===o.roomKey);
      if (!r || (detail&&o.roomKey!==roomKey) || (!editing && draft?.id===o.id)) return null;
      const [width,depth]=placementSize(o);
      const active=selected===o.point.key||hovered===o.point.key;
      return <FloorLayer key={o.id} number={r.floor} floor={floor}><group position={[r.x+o.x,.28,r.z+o.z]} rotation={[0,o.angle*Math.PI/180,0]}
        userData={{objectKey:o.point.key}}
        onPointerOver={e=>{if(!draft){e.stopPropagation();setHovered(o.point.key);}}} onPointerOut={()=>setHovered(null)}
        onDoubleClick={e=>{e.stopPropagation();if(!draft && e.button===0 && e.delta<5)onFocusPoint(o.point.key);}}
        onClick={e=>{e.stopPropagation();if(!draft && e.button===0 && e.delta<5)onSelect(o.point.key);}}>
        {o.kind === "BAN" ? <Desk roomDetail={detail} model={o.model} width={width} depth={depth} equipment={o.point.equipment} assets={o.point.assets} layoutAssets={o.point.layoutAssets} selected={active && !editing} activeEquipment={selected===o.point.key ? activeEquipment : undefined} activeAsset={selected===o.point.key ? activeAsset : undefined} onEquipment={!draft ? (kind,focus,assetId)=>onEquipment(o.point.key,kind,focus,assetId) : undefined}/> : <>
          <mesh position={[0,.06,0]}><cylinderGeometry args={[.35,.35,.12,20]}/><meshStandardMaterial color={active ? "#c44c37":"#789cae"}/></mesh>
          <EquipmentDisplay roomDetail={detail} equipment={o.point.equipment} assets={o.point.assets} layoutAssets={o.point.layoutAssets} width={width} depth={depth} height={.12} activeEquipment={selected===o.point.key ? activeEquipment : undefined} activeAsset={selected===o.point.key ? activeAsset : undefined} onEquipment={!draft ? (kind,focus,assetId)=>onEquipment(o.point.key,kind,focus,assetId) : undefined} />
        </>}
        {o.chair && <group position={[0,0,depth/2+.305]} rotation-y={o.point.occupants?.length ? 0 : .27}>
          <OfficeChair model={o.chair}/>
        </group>}
        {(o.point.occupants ?? []).slice().sort((a,b)=>Number(b.id===person)-Number(a.id===person)).slice(0,3).map((p,index,people)=>{
          const {x,z,seated}=occupantPosition(o,index,people.length);
          return <group key={p.id} position={[x,0,z]} userData={{personId:p.id}}
            onClick={e=>{e.stopPropagation();if(!draft && e.button===0 && e.delta<5)onPerson(o.point.key,p.id);}}>
            <OfficePerson selected={selected===o.point.key&&person===p.id} seated={seated}/>
          </group>;
        })}
        {editing && <DeskOutline width={width} depth={depth} invalid={!!invalid} />}
        {active && !editing && <mesh rotation={[-Math.PI/2,0,0]} position={[0,.015,0]}><planeGeometry args={[width+.2,depth+.2]}/><meshBasicMaterial color="#c44c37" transparent opacity={.25}/></mesh>}
      </group></FloorLayer>;
    })}
    {draft && room && <group position={[room.x,floorElevation(room.floor)+.28,room.z]}>
      {moving && <mesh position={[0,3,0]} rotation={[-Math.PI/2,0,0]} onClick={place}>
        <shapeGeometry args={[surface]}/><meshBasicMaterial transparent opacity={.03} color="#789cae" depthWrite={false}/>
      </mesh>}
      {draft.point && !(draft.id && draft.kind === "BAN") && <group position={[draft.point.x,0,draft.point.z]} rotation={[0,draft.angle*Math.PI/180,0]}>
        {draft.kind === "BAN" ? <>
          <Desk roomDetail={detail} model={draft.model} width={placementSize(draft)[0]} depth={placementSize(draft)[1]} equipment={[]} selected={false}/>
          {draft.chair && <group position-z={placementSize(draft)[1]/2+.305} rotation-y={.27}><OfficeChair model={draft.chair}/></group>}
        </> : <mesh position={[0,.12,0]}>
          <boxGeometry args={[placementSize(draft)[0],.24,placementSize(draft)[1]]}/>
          <meshStandardMaterial color={invalid ? "#dc2626":validColor} transparent opacity={.7}/>
        </mesh>}
        <mesh rotation={[-Math.PI/2,0,0]} position={[0,.02,0]}><planeGeometry args={[placementSize(draft)[0]+.2,placementSize(draft)[1]+.2]}/><meshBasicMaterial color={invalid?"#dc2626":validColor} transparent opacity={.3}/></mesh>
      </group>}
    </group>}
  </>;
}

function DeskOutline({ width, depth, invalid }: { width: number; depth: number; invalid: boolean }) {
  const w = width + .14, d = depth + .14;
  return <group position-y={.018}>
    {[-1,1].map(side => <group key={side}>
      <mesh position-x={side*w/2}><boxGeometry args={[.012,.008,d]}/><meshBasicMaterial color="#dc2626"/></mesh>
      <mesh position-z={side*d/2}><boxGeometry args={[w,.008,.012]}/><meshBasicMaterial color="#dc2626"/></mesh>
    </group>)}
    {invalid && <mesh rotation-x={-Math.PI/2}><planeGeometry args={[w,d]}/><meshBasicMaterial color="#dc2626" transparent opacity={.3}/></mesh>}
  </group>;
}
