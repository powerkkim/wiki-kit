package com.sample.common;

@Mapper
public interface CodeMapper {
    List<Code> selectCodes(String group);
    int countCode(String group, String code);
    int selectClaimCount();
}
