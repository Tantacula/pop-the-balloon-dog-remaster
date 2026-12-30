.386
.model flat
.code
; Point addition used by physics and by nested animation frames
    mov eax, [esp+8]
    fld qword ptr [eax]
    fadd qword ptr [ecx]
    jmp short finish
; Only the final sprite and text draws get a viewport offset
screenPoint:
    mov eax, [esp+8]
    fld qword ptr [eax]
    fadd qword ptr [ecx]
    push 106
    fiadd dword ptr [esp]
    pop edx
finish:
    fld qword ptr [eax+8]
    fadd qword ptr [ecx+8]
    mov eax, [esp+4]
    fstp qword ptr [eax+8]
    fstp qword ptr [eax]
    ret 8
end
