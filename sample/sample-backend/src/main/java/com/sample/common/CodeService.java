package com.sample.common;

@Service
public class CodeService {

    private final CodeMapper codeMapper;

    public List<Code> list(String group) {
        return codeMapper.selectCodes(group);
    }

    public boolean exists(String group, String code) {
        return codeMapper.countCode(group, code) > 0;
    }

    public int claimCount() {
        return codeMapper.selectClaimCount();
    }
}
