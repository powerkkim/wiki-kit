package com.sample.common;

@RestController
@RequestMapping("/api/common")
public class CodeController {

    private final CodeService codeService;

    @GetMapping("/codes")
    public List<Code> codes(@RequestParam String group) {
        return codeService.list(group);
    }
}
