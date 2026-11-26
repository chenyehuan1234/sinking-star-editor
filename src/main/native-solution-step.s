# Windows x64 playback for the verified retail executable. Assemble with GNU as
# and copy the .text image and native_load offset into native-solution-runtime.ts.
# Addresses are virtual addresses from that executable's preferred image base.
.intel_syntax noprefix
.text
.equ text_addr, 0x141140000
.equ mailbox_addr, 0x1410e0100
.equ manager_history_cursor, 0x4168
.equ gate_count, 0x830
.equ gate_list, 0x838
.equ gate_open, 0x338
.equ gate_open_t, 0x36c

.macro call_va addr
 .byte 0xe8
 .long \addr - text_addr - (. - native_step) - 4
.endm
.macro load_module_qword regbytes, addr
 .byte 0x48,0x8b,\regbytes
 .long \addr - text_addr - (. - native_step) - 4
.endm
.macro mailbox
 .byte 0x4c,0x8d,0x15
 .long mailbox_addr - text_addr - (. - native_step) - 4
.endm

native_step:
 sub rsp,0x88
 mov [rsp+0x70],rcx
 mov [rsp+0x78],rdx
 mov rax,[rsp+0xb0]
 mov [rsp+0x20],rax
 call_va 0x140285d70                 # original player lookup
 mov [rsp+0x80],rax
 mailbox
 mov rdx,[rsp+0x78]
 cmp qword ptr [rdx+0x3f20],8
 jne inactive
 mov r11,[rdx+0x3f28]
 test r11,r11
 jz inactive
 mov ecx,[r10+4]                      # recorded step limit
 test ecx,ecx
 jz inactive
 cmp qword ptr [r11+0x18],rcx
 jne inactive
 mov r8,[rdx+manager_history_cursor]
 dec r8
 cmp r8,rcx
 ja inactive

 xor eax,eax
 xchg eax,[r10]                      # a relative key/button command
 test eax,eax
 jnz direction
 mov eax,[r10+8]                     # absolute seek target, encoded as step + 1
 test eax,eax
 jz publish
 lea r9d,[rax-1]
 cmp r9d,ecx
 ja clear_target
 sub r9d,r8d
 jz clear_target
 mov eax,r9d
 jmp direction
clear_target:
 xor r9d,r9d
 lock cmpxchg [r10+8],r9d
 jmp publish

direction:
 xor r9d,r9d
 test eax,eax
 jns forward
 dec r8
 jmp bounds
forward:
 inc r9d
bounds:
 cmp r8,rcx
 jae publish
 imul r8,r8,0x1e0
 add r8,[r11+0x20]
 xorps xmm0,xmm0
 movups [rsp+0x30],xmm0
 movups [rsp+0x40],xmm0
 movups [rsp+0x50],xmm0
 movups [rsp+0x60],xmm0
 load_module_qword 0x05,0x14071e878
 mov [rsp+0x48],rax
 load_module_qword 0x05,0x14071e880
 mov [rsp+0x50],rax
 lea rax,[rsp+0x30]
 mov [rsp+0x28],rax
 mov byte ptr [rsp+0x20],1
 mov rcx,[rsp+0x70]
 call_va 0x14030f060                 # apply the next or previous undo event
 mov rdx,[rsp+0x78]
 mailbox
 jmp sync_gates

publish:
 cmp dword ptr [r10+12],0
 jne cursor
sync_gates:
 # Game history restores Gate.open. Its animation progress is transient.
 # Match the game's immediate transition endpoints in either direction.
 mov rcx,[rdx+gate_count]
 test rcx,rcx
 jle cursor
 mov r8,[rdx+gate_list]
 mov r11d,0x3f800000
gate:
 mov r9,[r8]
 xor eax,eax
 cmp byte ptr [r9+gate_open],0
 cmovne eax,r11d
 mov dword ptr [r9+gate_open_t],eax
 add r8,8
 dec rcx
 jnz gate
cursor:
 mov eax,[rdx+manager_history_cursor]
 mov [r10+12],eax                    # only publish after the gate states line up
 jmp idle
inactive:
 mov dword ptr [r10+12],0
idle:
 mov rax,[rsp+0x80]
 add rsp,0x88
 ret

native_load:
 mov qword ptr [rdx+manager_history_cursor],1
 ret
